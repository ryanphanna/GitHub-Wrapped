import { MONTHS } from '@/lib/themes'
import type { MonthlyStats, YearlyStats } from '@/lib/types'
import LANGUAGE_COLORS_JSON from '@/lib/language-colors.json'

const LANGUAGE_COLORS: Record<string, string> = LANGUAGE_COLORS_JSON

export type { MonthlyStats, YearlyStats }

const GITHUB_API = 'https://api.github.com'
const GITHUB_USERNAME_PATTERN = /^[a-z\d](?:[a-z\d-]{0,38})$/i

export function isValidGitHubUsername(username: string): boolean {
  return GITHUB_USERNAME_PATTERN.test(username)
}

function normalizeGitHubUsername(username: string): string {
  const normalized = username.trim()
  if (!isValidGitHubUsername(normalized)) {
    throw new Error('Invalid GitHub username')
  }
  return normalized
}

function githubUrl(pathname: string, params?: Record<string, string>): URL {
  const url = new URL(pathname, GITHUB_API)
  if (url.origin !== GITHUB_API) {
    throw new Error('Invalid GitHub API URL')
  }
  for (const [key, value] of Object.entries(params ?? {})) {
    url.searchParams.set(key, value)
  }
  return url
}

// In-memory cache for monthly and yearly stats. Module-level state persists
// between requests on the same Next.js server instance.
const MONTHLY_STATS_TTL = 60 * 60 * 1000 // 1 hour in ms
const monthlyStatsCache = new Map<string, { data: MonthlyStats; cachedAt: number }>()

const YEARLY_STATS_TTL = 60 * 60 * 1000 // 1 hour in ms
const yearlyStatsCache = new Map<string, { data: YearlyStats; cachedAt: number }>()

function dateRange(month: number, year: number) {
  const from = `${year}-${String(month).padStart(2, '0')}-01`
  const lastDay = new Date(year, month, 0).getDate()
  const to = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
  return { from, to }
}

const RATE_LIMIT_MESSAGE = 'GitHub API rate limit reached — wait a minute and try again, or add a GitHub token to increase your limit'
const MAX_RETRY_WAIT = 10_000 // give up rather than keep the user waiting longer
const SEARCH_PAGE_SIZE = 100
const SEARCH_MAX_RESULTS = 1000 // GitHub search never returns more than this

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

function retryWait(res: Response, fallback: number): number {
  const retryAfter = res.headers.get('retry-after')
  if (retryAfter) return parseInt(retryAfter, 10) * 1000
  if (res.headers.get('x-ratelimit-remaining') === '0') {
    return parseInt(res.headers.get('x-ratelimit-reset') ?? '0', 10) * 1000 - Date.now() + 1000
  }
  return fallback
}

// Throws when rate limited, so a refused request can never be read as "0".
async function ghFetch(url: URL, token?: string, init?: RequestInit): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'github-wrapped-app',
    'X-GitHub-Api-Version': '2022-11-28',
  }
  if (token) headers['Authorization'] = `Bearer ${token}`

  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { headers, cache: 'no-store', ...init })
    if (res.status === 401) throw new Error('GitHub didn’t accept the token — it may be mistyped or expired')
    if (res.status !== 429 && res.status !== 403) return res
    const wait = Math.max(0, retryWait(res, 1000 * 2 ** attempt))
    if (attempt === 3 || wait > MAX_RETRY_WAIT) throw new Error(RATE_LIMIT_MESSAGE)
    await sleep(wait)
  }
}

async function ghJson<T>(url: URL, token?: string, init?: RequestInit): Promise<T> {
  const res = await ghFetch(url, token, init)
  if (!res.ok) throw new Error(`GitHub API error: ${res.status}`)
  return res.json()
}

interface SearchResult<T> {
  total_count: number
  incomplete_results: boolean
  items: T[]
}

async function ghSearch<T>(
  kind: 'commits' | 'issues',
  q: string,
  token?: string,
  params?: Record<string, string>
): Promise<SearchResult<T>> {
  const url = githubUrl(`/search/${kind}`, { q, per_page: '1', ...params })
  for (let attempt = 0; attempt < 3; attempt++) {
    const result = await ghJson<SearchResult<T>>(url, token)
    if (!result.incomplete_results) return result
    await sleep(1000)
  }
  throw new Error('GitHub returned incomplete results — please try again')
}

interface CommitItem {
  commit: { committer: { date: string } }
  repository: { full_name: string; private: boolean }
}

interface Activity {
  commits: number
  /** Activity per day, keyed by YYYY-MM-DD */
  daily: Map<string, number>
  /** Commits per repo, keyed by owner/name */
  repos: Map<string, number>
  /** False when `daily` came from the contribution calendar, which also counts PRs, issues and reviews */
  dailyIsCommits: boolean
}

function increment(map: Map<string, number>, key: string, by = 1) {
  map.set(key, (map.get(key) ?? 0) + by)
}

const commitQuery = (username: string, from: string, to: string) =>
  `author:${username} committer-date:${from}..${to}`

async function fetchActivity(
  username: string,
  from: string,
  to: string,
  token?: string,
  timezone = 'UTC'
): Promise<Activity> {
  const page = (n: number) => ghSearch<CommitItem>('commits', commitQuery(username, from, to), token, {
    per_page: String(SEARCH_PAGE_SIZE),
    page: String(n),
    sort: 'committer-date',
    order: 'desc',
  })

  const first = await page(1)
  const commits = first.total_count

  if (commits > SEARCH_MAX_RESULTS) {
    if (!token) throw new Error('Too much activity to count without a GitHub token')
    return { commits, ...(await fetchContributions(username, from, to, token)), dailyIsCommits: false }
  }

  // One at a time: GitHub blocks bursts of searches.
  const items = [...first.items]
  for (let n = 2; n <= Math.ceil(commits / SEARCH_PAGE_SIZE); n++) {
    items.push(...(await page(n)).items)
  }

  const daily = new Map<string, number>()
  const repos = new Map<string, number>()
  const toLocalDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  for (const item of items) {
    increment(daily, toLocalDate.format(new Date(item.commit.committer.date)))
    // Cards get shared, so never name a private repo
    if (!item.repository.private) increment(repos, item.repository.full_name)
  }
  return { commits, daily, repos, dailyIsCommits: true }
}

// Search stops at 1,000 results, so busier periods use the contribution calendar.
async function fetchContributions(username: string, from: string, to: string, token: string) {
  const query = `query($login: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $login) {
      contributionsCollection(from: $from, to: $to) {
        contributionCalendar { weeks { contributionDays { date contributionCount } } }
        commitContributionsByRepository(maxRepositories: 100) {
          repository { nameWithOwner isPrivate }
          contributions { totalCount }
        }
      }
    }
  }`
  const body = await ghJson<{
    data?: {
      user: {
        contributionsCollection: {
          contributionCalendar: { weeks: { contributionDays: { date: string; contributionCount: number }[] }[] }
          commitContributionsByRepository: {
            repository: { nameWithOwner: string; isPrivate: boolean }
            contributions: { totalCount: number }
          }[]
        }
      } | null
    }
    errors?: { message: string }[]
  }>(githubUrl('/graphql'), token, {
    method: 'POST',
    body: JSON.stringify({
      query,
      variables: { login: username, from: `${from}T00:00:00Z`, to: `${to}T23:59:59Z` },
    }),
  })
  const collection = body.data?.user?.contributionsCollection
  if (body.errors?.length || !collection) {
    throw new Error(`GitHub API error: ${body.errors?.[0]?.message ?? 'no contribution data'}`)
  }

  const daily = new Map<string, number>()
  for (const week of collection.contributionCalendar.weeks) {
    for (const day of week.contributionDays) daily.set(day.date, day.contributionCount)
  }
  const repos = new Map<string, number>()
  for (const { repository, contributions } of collection.commitContributionsByRepository) {
    if (!repository.isPrivate) repos.set(repository.nameWithOwner, contributions.totalCount)
  }
  return { daily, repos }
}

async function fetchProfile(username: string, token?: string) {
  const path = `/users/${encodeURIComponent(username)}`
  const res = await ghFetch(githubUrl(path), token)
  if (res.status === 404) throw new Error(`GitHub user "${username}" not found`)
  if (!res.ok) throw new Error(`GitHub API error: ${res.status}`)
  const user = await res.json()

  const repos = await ghJson<{ stargazers_count?: number }[]>(
    githubUrl(`${path}/repos`, { per_page: '100', sort: 'updated' }),
    token
  )
  return {
    username: user.login as string,
    avatarUrl: user.avatar_url as string,
    name: (user.name ?? user.login) as string,
    followers: (user.followers ?? 0) as number,
    totalStars: repos.reduce((sum, repo) => sum + (repo.stargazers_count ?? 0), 0),
  }
}

async function fetchPullRequestCount(username: string, from: string, to: string, token?: string) {
  return (await ghSearch('issues', `author:${username} type:pr created:${from}..${to}`, token)).total_count
}

async function fetchTopRepo(repos: Map<string, number>, token?: string) {
  const fullName = [...repos].sort(([, a], [, b]) => b - a)[0]?.[0]
  if (!fullName) return { topRepo: null, topLanguage: null, topLanguageColor: null }

  const [owner, topRepo] = fullName.split('/')
  let topLanguage: string | null = null
  if (isValidGitHubUsername(owner) && /^[a-zA-Z0-9_.-]+$/.test(topRepo)) {
    const res = await ghFetch(
      githubUrl(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(topRepo)}/languages`),
      token
    )
    if (res.ok) {
      const languages = Object.entries(await res.json()) as [string, number][]
      topLanguage = languages.sort(([, a], [, b]) => b - a)[0]?.[0] ?? null
    }
  }
  return {
    topRepo,
    topLanguage,
    topLanguageColor: topLanguage ? (LANGUAGE_COLORS[topLanguage] ?? '#6e7681') : null,
  }
}

function monthDays(month: number, year: number): string[] {
  const prefix = `${year}-${String(month).padStart(2, '0')}`
  return Array.from(
    { length: new Date(year, month, 0).getDate() },
    (_, i) => `${prefix}-${String(i + 1).padStart(2, '0')}`
  )
}

export async function fetchMonthlyStats(
  username: string,
  month: number,
  year: number,
  token?: string,
  { timezone = 'UTC', useCache = true } = {}
): Promise<MonthlyStats> {
  const safeUsername = normalizeGitHubUsername(username)
  const cacheKey = `${safeUsername}-${year}-${month}`
  const cached = monthlyStatsCache.get(cacheKey)
  if (useCache && cached && Date.now() - cached.cachedAt < MONTHLY_STATS_TTL) {
    return cached.data
  }

  const { from, to } = dateRange(month, year)
  const profile = await fetchProfile(safeUsername, token)
  const [activity, pullRequests] = await Promise.all([
    fetchActivity(safeUsername, from, to, token, timezone),
    fetchPullRequestCount(safeUsername, from, to, token),
  ])
  if (activity.commits === 0 && pullRequests === 0) {
    throw new Error(`No GitHub activity found for ${username} in ${MONTHS[month - 1]} ${year}`)
  }

  const result: MonthlyStats = {
    ...profile,
    month,
    year,
    commits: activity.commits,
    pullRequests,
    reposContributed: activity.repos.size,
    ...(await fetchTopRepo(activity.repos, token)),
    dailyCommits: monthDays(month, year).map(day => activity.daily.get(day) ?? 0),
  }

  if (useCache) monthlyStatsCache.set(cacheKey, { data: result, cachedAt: Date.now() })
  return result
}

export async function fetchYearlyStats(
  username: string,
  year: number,
  token?: string,
  { useCache = true } = {}
): Promise<YearlyStats> {
  const safeUsername = normalizeGitHubUsername(username)
  const cacheKey = `${safeUsername}-${year}`
  const cached = yearlyStatsCache.get(cacheKey)
  if (useCache && cached && Date.now() - cached.cachedAt < YEARLY_STATS_TTL) {
    return cached.data
  }

  const from = `${year}-01-01`
  const to = `${year}-12-31`
  const profile = await fetchProfile(safeUsername, token)
  const [activity, pullRequests] = await Promise.all([
    fetchActivity(safeUsername, from, to, token),
    fetchPullRequestCount(safeUsername, from, to, token),
  ])
  if (activity.commits === 0 && pullRequests === 0) {
    throw new Error(`No data found for ${username} in ${year}`)
  }

  const days = Array.from({ length: 12 }, (_, i) =>
    monthDays(i + 1, year).map(day => activity.daily.get(day) ?? 0)
  )
  const monthlyCommits: number[] = []
  for (const [i, month] of days.entries()) {
    if (activity.dailyIsCommits) {
      monthlyCommits.push(month.reduce((sum, count) => sum + count, 0))
    } else {
      const range = dateRange(i + 1, year)
      const query = commitQuery(safeUsername, range.from, range.to)
      monthlyCommits.push((await ghSearch('commits', query, token)).total_count)
    }
  }
  const bestMonthCommits = Math.max(...monthlyCommits)

  const result: YearlyStats = {
    ...profile,
    year,
    commits: activity.commits,
    pullRequests,
    reposContributed: activity.repos.size,
    ...(await fetchTopRepo(activity.repos, token)),
    dailyCommits: days.flat(),
    bestMonth: monthlyCommits.indexOf(bestMonthCommits) + 1,
    bestMonthCommits,
  }

  if (useCache) yearlyStatsCache.set(cacheKey, { data: result, cachedAt: Date.now() })
  return result
}

export { LANGUAGE_COLORS }
