import type { ReactNode } from 'react';

export type PortfolioNavItem<TPageKey extends string> = {
  key: TPageKey;
  label: string;
  description: string;
};

type PortfolioLayoutProps<TPageKey extends string> = {
  appName: string;
  appSubtitle: string;
  activePage: TPageKey;
  onChangePage: (page: TPageKey) => void;
  navItems: PortfolioNavItem<TPageKey>[];
  currentPageLabel: string;
  currentPageDescription: string;
  children: ReactNode;
};

export default function PortfolioLayout<TPageKey extends string>({
  appName,
  appSubtitle,
  activePage,
  onChangePage,
  navItems,
  currentPageLabel,
  currentPageDescription,
  children,
}: PortfolioLayoutProps<TPageKey>) {
  return (
    <div
      style={{
        minHeight: '100vh',
        background:
          'linear-gradient(180deg, rgba(79,70,229,0.05) 0%, rgba(255,255,255,0) 280px)',
      }}
    >
      <header
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          zIndex: 2000,
          backdropFilter: 'blur(14px)',
          background: 'rgba(255,255,255,0.88)',
          borderBottom: '1px solid rgba(226,232,240,0.95)',
          boxShadow: '0 10px 30px rgba(15,23,42,0.06)',
        }}
      >
        <div
          style={{
            maxWidth: 1280,
            margin: '0 auto',
            padding: '14px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 16,
              flexWrap: 'wrap',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                minWidth: 0,
              }}
            >
              <div
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 16,
                  display: 'grid',
                  placeItems: 'center',
                  fontWeight: 800,
                  fontSize: 18,
                  color: '#ffffff',
                  background:
                    'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)',
                  boxShadow: '0 10px 24px rgba(79,70,229,0.28)',
                  flexShrink: 0,
                }}
              >
                PC
              </div>

              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    flexWrap: 'wrap',
                    marginBottom: 4,
                  }}
                >
                  <h1
                    style={{
                      margin: 0,
                      fontSize: 20,
                      lineHeight: 1.2,
                      color: '#0f172a',
                    }}
                  >
                    {appName}
                  </h1>

                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      padding: '4px 10px',
                      borderRadius: 999,
                      fontSize: 12,
                      fontWeight: 700,
                      color: '#4338ca',
                      background: '#eef2ff',
                      border: '1px solid #c7d2fe',
                    }}
                  >
                    Portfolio Demo
                  </span>
                </div>

                <p
                  style={{
                    margin: 0,
                    color: '#475569',
                    fontSize: 14,
                    lineHeight: 1.5,
                  }}
                >
                  {appSubtitle}
                </p>
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  padding: '6px 10px',
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 700,
                  color: '#0f766e',
                  background: '#ecfeff',
                  border: '1px solid #99f6e4',
                }}
              >
                React + TypeScript
              </span>

              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  padding: '6px 10px',
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 700,
                  color: '#166534',
                  background: '#f0fdf4',
                  border: '1px solid #86efac',
                }}
              >
                Firebase / Firestore
              </span>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            {navItems.map((item) => {
              const isActive = item.key === activePage;

              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onChangePage(item.key)}
                  style={{
                    border: isActive
                      ? '1px solid #4f46e5'
                      : '1px solid #cbd5e1',
                    background: isActive ? '#4f46e5' : '#ffffff',
                    color: isActive ? '#ffffff' : '#334155',
                    borderRadius: 14,
                    padding: '10px 14px',
                    fontWeight: 700,
                    fontSize: 14,
                    cursor: 'pointer',
                    boxShadow: isActive
                      ? '0 10px 20px rgba(79,70,229,0.22)'
                      : '0 4px 12px rgba(15,23,42,0.04)',
                    transition: '0.2s ease',
                  }}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main
        style={{
          paddingTop: 132,
        }}
      >
        <div
          style={{
            maxWidth: 1280,
            margin: '0 auto',
            padding: '0 16px 8px',
          }}
        >
          <section
            style={{
              marginBottom: 12,
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 22,
              padding: 18,
              boxShadow: '0 10px 30px rgba(15,23,42,0.05)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: 16,
                alignItems: 'flex-start',
                flexWrap: 'wrap',
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    letterSpacing: '0.06em',
                    textTransform: 'uppercase',
                    color: '#6366f1',
                    marginBottom: 6,
                  }}
                >
                  Current View
                </div>

                <h2
                  style={{
                    margin: '0 0 6px 0',
                    fontSize: 24,
                    lineHeight: 1.2,
                    color: '#0f172a',
                  }}
                >
                  {currentPageLabel}
                </h2>

                <p
                  style={{
                    margin: 0,
                    color: '#475569',
                    fontSize: 14,
                    lineHeight: 1.6,
                  }}
                >
                  {currentPageDescription}
                </p>
              </div>

              <div
                style={{
                  display: 'grid',
                  gap: 8,
                  minWidth: 260,
                }}
              >
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 16,
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    color: '#334155',
                    fontSize: 13,
                    lineHeight: 1.6,
                  }}
                >
                  <strong style={{ color: '#0f172a' }}>想定課題:</strong>{' '}
                  現場の人員配置判断が属人化しやすく、不足工程や未配置スタッフが把握しづらい
                </div>

                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 16,
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    color: '#334155',
                    fontSize: 13,
                    lineHeight: 1.6,
                  }}
                >
                  <strong style={{ color: '#0f172a' }}>解決方法:</strong>{' '}
                  スキル登録・必要人数設定・当日配置・不足可視化を一連のUIでまとめて管理
                </div>
              </div>
            </div>
          </section>
        </div>

        {children}
      </main>
    </div>
  );
}