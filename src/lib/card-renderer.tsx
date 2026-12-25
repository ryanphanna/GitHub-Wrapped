import satori from 'satori'
import { Resvg } from '@resvg/resvg-js'
import React from 'react'
import { MONTHS, getTheme } from '@/lib/themes'
import type { MonthlyStats, YearlyStats } from '@/lib/types'

export interface RenderCardOptions {
  stats: MonthlyStats | YearlyStats
  theme: string
  mode: 'monthly' | 'yearly'
  month: number
  year: number
  avatarDataUri: string | null
  fonts: { regular: Buffer; bold: Buffer; extrabold: Buffer }
}

// Shades are relative to the person's own active days, so the pattern shows
// whether they average 2 commits a day or 200.
function heatScale(dailyCommits: number[]): (count: number) => number {
  const active = dailyCommits.filter(count => count > 0).sort((a, b) => a - b)
  const max = active[active.length - 1]
  const quartiles = [0.25, 0.5, 0.75].map(q => active[Math.floor(q * (active.length - 1))])
  return count => {
    if (count === 0) return 0
    if (count === max) return 4
    return 1 + quartiles.filter(limit => count > limit).length
  }
}

export async function renderCard({
  stats,
  theme,
  mode,
  month,
  year,
  avatarDataUri,
  fonts,
}: RenderCardOptions): Promise<Buffer> {
  const { regular, bold, extrabold } = fonts
  const activeTheme = getTheme(theme)
  const heatLevel = heatScale(stats.dailyCommits)

  const satoriOptions = {
    width: 1080,
    height: 1920,
    fonts: [
      { name: 'Inter', data: regular, weight: 400 as const, style: 'normal' as const },
      { name: 'Inter', data: bold, weight: 700 as const, style: 'normal' as const },
      { name: 'Inter', data: extrabold, weight: 800 as const, style: 'normal' as const },
    ],
  }

  if (mode === 'yearly') {
    const yearlyStats = stats as YearlyStats
    const {
      commits, pullRequests, reposContributed, topLanguage, topLanguageColor,
      topRepo, name: fullName, totalStars, followers, dailyCommits,
      bestMonth, bestMonthCommits,
    } = yearlyStats

    // Build 52×7 heatmap grid (ISO week layout: week columns, day rows)
    const jan1 = new Date(year, 0, 1)
    const startOffset = jan1.getDay() // 0=Sun, pad first week
    const totalDays = dailyCommits.length

    const cells: { day: number | null }[] = []
    for (let i = 0; i < startOffset; i++) cells.push({ day: null })
    for (let i = 0; i < totalDays; i++) cells.push({ day: i })
    while (cells.length % 7 !== 0) cells.push({ day: null })

    const weeks: { day: number | null }[][] = []
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))

    const CELL = 13
    const GAP = 3

    const yearlyCard = React.createElement(
      'div',
      {
        style: {
          width: 1080,
          height: 1920,
          background: activeTheme.bg,
          display: 'flex',
          flexDirection: 'column',
          boxSizing: 'border-box',
          padding: '90px 80px',
          fontFamily: 'Inter',
          position: 'relative',
        },
      },

      // Accent bar
      React.createElement('div', {
        style: { position: 'absolute', top: 0, left: 0, width: 1080, height: 6, background: activeTheme.accent },
      }),

      // Top bar
      React.createElement(
        'div',
        { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 } },
        React.createElement('span', { style: { color: activeTheme.subtext, fontSize: 24, fontWeight: 500, textTransform: 'uppercase', letterSpacing: '4px', opacity: 0.8 } }, 'github wrapped'),
        React.createElement('span', { style: { color: activeTheme.subtext, fontSize: 24, fontWeight: 500, textTransform: 'uppercase', letterSpacing: '4px', opacity: 0.8 } }, String(year)),
      ),

      // Spacer
      React.createElement('div', { style: { flex: 1 } }),

      // User Profile Header
      React.createElement(
        'div',
        { style: { display: 'flex', flexDirection: 'column', marginBottom: 32 } },
        React.createElement(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: 24 } },
          avatarDataUri && React.createElement('img', {
            src: avatarDataUri,
            width: 140,
            height: 140,
            style: { boxSizing: 'border-box', borderRadius: 70, border: `3px solid ${activeTheme.accent}`, opacity: 0.9 },
          } as React.ImgHTMLAttributes<HTMLImageElement>),
          React.createElement(
            'div',
            { style: { display: 'flex', flexDirection: 'column' } },
            fullName && React.createElement('span', { style: { color: activeTheme.text, fontSize: 64, fontWeight: 700, lineHeight: 1.1 } }, fullName),
            React.createElement('span', { style: { color: activeTheme.subtext, fontSize: 42, fontWeight: 400, marginTop: 4 } }, `@${yearlyStats.username}`),
          )
        )
      ),

      // Divider
      React.createElement('div', { style: { height: 1, background: activeTheme.divider, opacity: 0.5, marginBottom: 40 } }),

      // Hero stat — total commits
      React.createElement(
        'div',
        { style: { display: 'flex', flexDirection: 'column', marginBottom: 40, borderLeft: `6px solid ${activeTheme.accent}`, paddingLeft: 32 } },
        React.createElement('span', { style: { fontSize: 180, fontWeight: 800, color: activeTheme.text, lineHeight: 1, letterSpacing: '-6px' } }, commits.toLocaleString()),
        React.createElement('span', { style: { color: activeTheme.accent, fontSize: 42, marginTop: 8, fontWeight: 400, opacity: 0.8 } }, 'commits this year'),
      ),

      // Heatmap — 52-week banner
      React.createElement(
        'div',
        {
          style: {
            display: 'flex',
            flexDirection: 'column',
            marginBottom: 48,
            background: activeTheme.cardBg,
            border: `1px solid ${activeTheme.divider}`,
            borderRadius: 24,
            padding: '32px',
            boxShadow: '0 4px 12px rgba(0,0,0,0.02)',
          },
        },
        React.createElement(
          'div',
          { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 } },
          React.createElement('span', { style: { color: activeTheme.subtext, fontSize: 24, letterSpacing: '4px', fontWeight: 700 } }, 'CONTRIBUTION INTENSITY'),
          React.createElement('span', { style: { color: activeTheme.subtext, fontSize: 22, fontWeight: 400, opacity: 0.6 } }, `${year}`),
        ),
        // Weeks as columns, days as rows
        React.createElement(
          'div',
          { style: { display: 'flex', flexDirection: 'row', gap: GAP } },
          weeks.map((week, wi) =>
            React.createElement(
              'div',
              { key: wi, style: { display: 'flex', flexDirection: 'column', gap: GAP } },
              week.map((cell, di) => {
                let bg = 'transparent'
                if (cell.day !== null) {
                  const count = dailyCommits[cell.day] ?? 0
                  const level = heatLevel(count)
                  bg = activeTheme.heatmap[level]
                }
                return React.createElement('div', {
                  key: di,
                  style: { width: CELL, height: CELL, borderRadius: 2, background: bg },
                })
              })
            )
          )
        )
      ),

      // Best month stat
      React.createElement(
        'div',
        {
          style: {
            display: 'flex',
            flexDirection: 'column',
            marginBottom: 48,
            background: activeTheme.cardBg,
            border: `1px solid ${activeTheme.accent}`,
            borderRadius: 24,
            padding: '28px 36px',
            boxShadow: '0 4px 12px rgba(0,0,0,0.02)',
          },
        },
        React.createElement('span', { style: { color: activeTheme.subtext, fontSize: 20, letterSpacing: '2px', fontWeight: 600, marginBottom: 12 } }, 'BEST MONTH'),
        React.createElement(
          'div',
          { style: { display: 'flex', alignItems: 'baseline', gap: 20 } },
          React.createElement('span', { style: { fontSize: 56, fontWeight: 700, color: activeTheme.text, lineHeight: 1 } }, MONTHS[bestMonth - 1]),
          React.createElement('span', { style: { fontSize: 36, fontWeight: 400, color: activeTheme.accent, opacity: 0.8 } }, `${bestMonthCommits} commits`),
        )
      ),

      // Secondary stats 4-column row
      React.createElement(
        'div',
        { style: { display: 'flex', gap: 16, marginBottom: 48, width: '100%' } },
        React.createElement('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, background: activeTheme.cardBg, border: `1px solid ${activeTheme.divider}`, borderRadius: 24, padding: '20px 24px' } },
          React.createElement('span', { style: { fontSize: 48, fontWeight: 700, color: activeTheme.text, lineHeight: 1 } }, String(pullRequests)),
          React.createElement('span', { style: { color: activeTheme.subtext, fontSize: 20, marginTop: 8 } }, 'pull requests')
        ),
        React.createElement('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, background: activeTheme.cardBg, border: `1px solid ${activeTheme.divider}`, borderRadius: 24, padding: '20px 24px' } },
          React.createElement('span', { style: { fontSize: 48, fontWeight: 700, color: activeTheme.text, lineHeight: 1 } }, String(reposContributed)),
          React.createElement('span', { style: { color: activeTheme.subtext, fontSize: 20, marginTop: 8 } }, 'repos')
        ),
        React.createElement('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, background: activeTheme.cardBg, border: `1px solid ${activeTheme.divider}`, borderRadius: 24, padding: '20px 24px' } },
          React.createElement('span', { style: { fontSize: 48, fontWeight: 700, color: activeTheme.text, lineHeight: 1 } }, totalStars > 999 ? `${(totalStars / 1000).toFixed(1)}k` : String(totalStars)),
          React.createElement('span', { style: { color: activeTheme.subtext, fontSize: 20, marginTop: 8 } }, 'total stars')
        ),
        React.createElement('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, background: activeTheme.cardBg, border: `1px solid ${activeTheme.divider}`, borderRadius: 24, padding: '20px 24px' } },
          React.createElement('span', { style: { fontSize: 48, fontWeight: 700, color: activeTheme.text, lineHeight: 1 } }, followers > 999 ? `${(followers / 1000).toFixed(1)}k` : String(followers)),
          React.createElement('span', { style: { color: activeTheme.subtext, fontSize: 20, marginTop: 8 } }, 'followers')
        ),
      ),

      // Bottom row (Language & Repo)
      React.createElement(
        'div',
        { style: { display: 'flex', gap: 16, width: '100%' } },
        topLanguage
          ? React.createElement('div', { style: { display: 'flex', flexDirection: 'column', background: activeTheme.cardBg, border: `1px solid ${activeTheme.divider}`, borderRadius: 24, padding: '32px 36px', flex: 1 } },
            React.createElement('span', { style: { color: activeTheme.subtext, fontSize: 20, letterSpacing: '2px', fontWeight: 600, marginBottom: 16 } }, 'TOP LANGUAGE'),
            React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 16 } },
              React.createElement('div', { style: { width: 24, height: 24, borderRadius: '50%', background: topLanguageColor ?? activeTheme.accent, flexShrink: 0 } }),
              React.createElement('span', { style: { fontSize: 44, fontWeight: 700, color: activeTheme.text, lineHeight: 1 } }, topLanguage),
            )
          )
          : React.createElement('div', { style: { flex: 1 } }),
        topRepo
          ? React.createElement('div', { style: { display: 'flex', flexDirection: 'column', background: activeTheme.cardBg, border: `1px solid ${activeTheme.divider}`, borderRadius: 24, padding: '32px 36px', flex: 1 } },
            React.createElement('span', { style: { color: activeTheme.subtext, fontSize: 20, letterSpacing: '2px', fontWeight: 600, marginBottom: 16 } }, 'TOP REPO'),
            React.createElement('span', { style: { fontSize: 36, fontWeight: 700, color: activeTheme.text, lineHeight: 1.1 } }, topRepo.length > 20 ? topRepo.slice(0, 18) + '...' : topRepo)
          )
          : React.createElement('div', { style: { flex: 1 } }),
      ),

      React.createElement('div', { style: { flex: 1 } }),

      // Footer
      React.createElement(
        'div',
        { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
        React.createElement('span', { style: { color: activeTheme.subtext, opacity: 0.5, fontSize: 24, fontWeight: 400 } }, `github.com/${yearlyStats.username}`),
        React.createElement('span', { style: { color: activeTheme.subtext, opacity: 0.5, fontSize: 24, fontWeight: 400 } }, 'github wrapped'),
      ),
    )

    const svg = await satori(yearlyCard, satoriOptions)
    const resvg = new Resvg(svg, { fitTo: { mode: 'width', value: 1080 } })
    return Buffer.from(new Uint8Array(resvg.render().asPng()))
  }

  // --- Monthly card ---
  const monthlyStats = stats as MonthlyStats
  const {
    commits, pullRequests, reposContributed, topLanguage, topLanguageColor,
    topRepo, name: fullName, totalStars, followers, dailyCommits,
  } = monthlyStats

  const card = React.createElement(
    'div',
    {
      style: {
        width: 1080,
        height: 1920,
        background: activeTheme.bg,
        display: 'flex',
        flexDirection: 'column',
        boxSizing: 'border-box',
        padding: '90px 80px',
        fontFamily: 'Inter',
        position: 'relative',
      },
    },

    // Accent bar at top
    React.createElement('div', {
      style: {
        position: 'absolute',
        top: 0,
        left: 0,
        width: 1080,
        height: 6,
        background: activeTheme.accent,
      },
    }),

    // Top bar
    React.createElement(
      'div',
      {
        style: {
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 10,
        }
      },
      React.createElement('span', {
        style: {
          color: activeTheme.subtext,
          fontSize: 24,
          fontWeight: 500,
          textTransform: 'uppercase',
          letterSpacing: '4px',
          opacity: 0.8,
        }
      }, 'github wrapped'),
      React.createElement('span', {
        style: {
          color: activeTheme.subtext,
          fontSize: 24,
          fontWeight: 500,
          textTransform: 'uppercase',
          letterSpacing: '4px',
          opacity: 0.8,
        }
      }, `${MONTHS[month - 1]} ${year}`),
    ),

    // Spacer
    React.createElement('div', { style: { flex: 1 } }),

    // User Profile Header
    React.createElement(
      'div',
      { style: { display: 'flex', flexDirection: 'column', marginBottom: 32 } },
      React.createElement(
        'div',
        { style: { display: 'flex', alignItems: 'center', gap: 24 } },
        avatarDataUri && React.createElement('img', {
          src: avatarDataUri,
          width: 140,
          height: 140,
          style: {
            boxSizing: 'border-box', borderRadius: 70,
            border: `3px solid ${activeTheme.accent}`,
            opacity: 0.9,
          }
        } as React.ImgHTMLAttributes<HTMLImageElement>),
        React.createElement(
          'div',
          { style: { display: 'flex', flexDirection: 'column' } },
          fullName && React.createElement(
            'span',
            { style: { color: activeTheme.text, fontSize: 64, fontWeight: 700, lineHeight: 1.1 } },
            fullName
          ),
          React.createElement(
            'span',
            { style: { color: activeTheme.subtext, fontSize: 42, fontWeight: 400, marginTop: 4 } },
            `@${monthlyStats.username}`
          ),
        )
      )
    ),

    // Divider
    React.createElement('div', { style: { height: 1, background: activeTheme.divider, opacity: 0.5, marginBottom: 40 } }),

    // Commits — the hero stat
    React.createElement(
      'div',
      {
        style: {
          display: 'flex',
          flexDirection: 'column',
          marginBottom: 40,
          borderLeft: `6px solid ${activeTheme.accent}`,
          paddingLeft: 32,
        },
      },
      React.createElement(
        'span',
        {
          style: {
            fontSize: 180,
            fontWeight: 800,
            color: activeTheme.text,
            lineHeight: 1,
            letterSpacing: '-6px',
          },
        },
        commits.toLocaleString(),
      ),
      React.createElement(
        'span',
        { style: { color: activeTheme.accent, fontSize: 42, marginTop: 8, fontWeight: 400, opacity: 0.8 } },
        'commits this month',
      ),
    ),

    // Secondary stats 4-column row
    React.createElement(
      'div',
      { style: { display: 'flex', gap: 16, marginBottom: 48, width: '100%' } },
      // PRs
      React.createElement('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, background: activeTheme.cardBg, border: `1px solid ${activeTheme.divider}`, borderRadius: 24, padding: '20px 24px', boxShadow: '0 4px 12px rgba(0,0,0,0.02)' } },
        React.createElement('span', { style: { fontSize: 48, fontWeight: 700, color: activeTheme.text, lineHeight: 1 } }, String(pullRequests)),
        React.createElement('span', { style: { color: activeTheme.subtext, fontSize: 20, marginTop: 8, fontWeight: 400 } }, 'pull requests')
      ),
      // Repos
      React.createElement('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, background: activeTheme.cardBg, border: `1px solid ${activeTheme.divider}`, borderRadius: 24, padding: '20px 24px', boxShadow: '0 4px 12px rgba(0,0,0,0.02)' } },
        React.createElement('span', { style: { fontSize: 48, fontWeight: 700, color: activeTheme.text, lineHeight: 1 } }, String(reposContributed)),
        React.createElement('span', { style: { color: activeTheme.subtext, fontSize: 20, marginTop: 8, fontWeight: 400 } }, 'repos')
      ),
      // Stars
      React.createElement('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, background: activeTheme.cardBg, border: `1px solid ${activeTheme.divider}`, borderRadius: 24, padding: '20px 24px', boxShadow: '0 4px 12px rgba(0,0,0,0.02)' } },
        React.createElement('span', { style: { fontSize: 48, fontWeight: 700, color: activeTheme.text, lineHeight: 1 } }, totalStars > 999 ? `${(totalStars / 1000).toFixed(1)}k` : String(totalStars)),
        React.createElement('span', { style: { color: activeTheme.subtext, fontSize: 20, marginTop: 8, fontWeight: 400 } }, 'total stars')
      ),
      // Followers
      React.createElement('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, background: activeTheme.cardBg, border: `1px solid ${activeTheme.divider}`, borderRadius: 24, padding: '20px 24px', boxShadow: '0 4px 12px rgba(0,0,0,0.02)' } },
        React.createElement('span', { style: { fontSize: 48, fontWeight: 700, color: activeTheme.text, lineHeight: 1 } }, followers > 999 ? `${(followers / 1000).toFixed(1)}k` : String(followers)),
        React.createElement('span', { style: { color: activeTheme.subtext, fontSize: 20, marginTop: 8, fontWeight: 400 } }, 'followers')
      )
    ),

    // HeatMap Section (7x5 Grid layout)
    (() => {
      const firstDay = new Date(year, month - 1, 1).getDay() // 0-6 (Sun-Sat)
      const daysInMonth = dailyCommits.length

      // We want rows (weeks), each with 7 columns (days, Sun-Sat).
      const rows: number[][] = []
      let currentRow: number[] = []

      // Pad the first week
      for (let i = 0; i < firstDay; i++) {
        currentRow.push(-1)
      }

      // Fill in days
      for (let d = 1; d <= daysInMonth; d++) {
        currentRow.push(d)
        if (currentRow.length === 7) {
          rows.push(currentRow)
          currentRow = []
        }
      }

      // Pad the last week
      if (currentRow.length > 0) {
        while (currentRow.length < 7) {
          currentRow.push(-1)
        }
        rows.push(currentRow)
      }

      return React.createElement(
        'div',
        {
          style: {
            display: 'flex',
            flexDirection: 'column',
            marginBottom: 48,
            background: activeTheme.cardBg,
            border: `1px solid ${activeTheme.divider}`,
            borderRadius: 24,
            padding: '32px',
            alignItems: 'center',
            boxShadow: '0 4px 12px rgba(0,0,0,0.02)',
          },
        },
        React.createElement(
          'div', { style: { width: '100%', display: 'flex' } },
          React.createElement(
            'span',
            { style: { color: activeTheme.subtext, fontSize: 24, letterSpacing: '4px', fontWeight: 700, marginBottom: 36 } },
            'CONTRIBUTION INTENSITY'
          )
        ),
        React.createElement(
          'div',
          {
            style: {
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            },
          },
          rows.map((row, rowIndex) =>
            React.createElement(
              'div',
              {
                key: rowIndex,
                style: {
                  display: 'flex',
                  flexDirection: 'row',
                  gap: 12,
                }
              },
              row.map((day, colIndex) => {
                let bg = 'transparent'
                if (day !== -1) {
                  const count = dailyCommits[day - 1] || 0
                  const level = heatLevel(count)
                  bg = activeTheme.heatmap[level]
                }

                return React.createElement('div', {
                  key: colIndex,
                  style: {
                    width: 84,
                    height: 84,
                    borderRadius: 12,
                    background: bg,
                  }
                })
              })
            )
          )
        )
      )
    })(),

    // Bottom row (Language & Repo)
    React.createElement(
      'div',
      { style: { display: 'flex', gap: 16, width: '100%' } },
      topLanguage
        ? React.createElement(
          'div',
          {
            style: {
              display: 'flex',
              flexDirection: 'column',
              background: activeTheme.cardBg,
              border: `1px solid ${activeTheme.divider}`,
              borderRadius: 24,
              padding: '32px 36px',
              flex: 1,
              boxShadow: '0 4px 12px rgba(0,0,0,0.02)',
            },
          },
          React.createElement('span', { style: { color: activeTheme.subtext, fontSize: 20, letterSpacing: '2px', fontWeight: 600, marginBottom: 16 } }, 'TOP LANGUAGE'),
          React.createElement(
            'div',
            { style: { display: 'flex', alignItems: 'center', gap: 16 } },
            React.createElement('div', {
              style: { width: 24, height: 24, borderRadius: '50%', background: topLanguageColor ?? activeTheme.accent, flexShrink: 0 },
            }),
            React.createElement('span', { style: { fontSize: 44, fontWeight: 700, color: activeTheme.text, lineHeight: 1 } }, topLanguage),
          )
        )
        : React.createElement('div', { style: { flex: 1 } }),

      topRepo
        ? React.createElement(
          'div',
          {
            style: {
              display: 'flex',
              flexDirection: 'column',
              background: activeTheme.cardBg,
              border: `1px solid ${activeTheme.divider}`,
              borderRadius: 24,
              padding: '32px 36px',
              flex: 1,
              boxShadow: '0 4px 12px rgba(0,0,0,0.02)',
            },
          },
          React.createElement('span', { style: { color: activeTheme.subtext, fontSize: 20, letterSpacing: '2px', fontWeight: 600, marginBottom: 16 } }, 'TOP REPO'),
          React.createElement('span', { style: { fontSize: 36, fontWeight: 700, color: activeTheme.text, lineHeight: 1.1 } }, topRepo.length > 20 ? topRepo.slice(0, 18) + '...' : topRepo)
        )
        : React.createElement('div', { style: { flex: 1 } }),
    ),

    // Push footer to bottom
    React.createElement('div', { style: { flex: 1 } }),

    // Footer
    React.createElement(
      'div',
      { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
      React.createElement(
        'span',
        { style: { color: activeTheme.subtext, opacity: 0.5, fontSize: 24, fontWeight: 400 } },
        `github.com/${monthlyStats.username}`,
      ),
      React.createElement(
        'span',
        { style: { color: activeTheme.subtext, opacity: 0.5, fontSize: 24, fontWeight: 400 } },
        'github wrapped',
      ),
    ),
  )

  const svg = await satori(card, satoriOptions)
  const resvg = new Resvg(svg, { fitTo: { mode: 'width', value: 1080 } })
  return Buffer.from(new Uint8Array(resvg.render().asPng()))
}
