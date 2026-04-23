import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  createEmptyProcessNeeds,
  createEmptySkillLevels,
  PROCESS_MASTER,
  type ProcessKey,
} from '../constants/processes';
import type {
  DailyAssignment,
  DailyRequirement,
  ProcessNeeds,
  Worker,
  WorkerAssignmentMap,
} from '../types/ops';

const SITE_ID = 'phyz-kawasaki-01';

const employeeTypeLabels: Record<Worker['employeeType'], string> = {
  full_time: '正社員',
  part_time: 'パート',
  temp: '派遣',
};

const skillLevelLabels: Record<number, string> = {
  0: '-',
  1: '補助可',
  2: '自走可',
  3: '指導可',
};

function getTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getRequirementDocId(siteId: string, date: string): string {
  return `${siteId}_${date}`;
}

function getAssignmentDocId(siteId: string, date: string): string {
  return `${siteId}_${date}`;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return '不明なエラーが発生しました。';
}

function normalizeWorker(id: string, data: Record<string, unknown>): Worker {
  return {
    id,
    name: typeof data.name === 'string' ? data.name : '',
    employeeType: (data.employeeType as Worker['employeeType']) ?? 'part_time',
    siteId: typeof data.siteId === 'string' ? data.siteId : SITE_ID,
    active: typeof data.active === 'boolean' ? data.active : true,
    skillLevels: {
      ...createEmptySkillLevels(),
      ...(typeof data.skillLevels === 'object' && data.skillLevels
        ? (data.skillLevels as Record<ProcessKey, number>)
        : {}),
    },
    memo: typeof data.memo === 'string' ? data.memo : '',
  };
}

function normalizeRequirement(
  id: string,
  data: Record<string, unknown>
): DailyRequirement {
  return {
    id,
    date: typeof data.date === 'string' ? data.date : getTodayKey(),
    siteId: typeof data.siteId === 'string' ? data.siteId : SITE_ID,
    processNeeds: {
      ...createEmptyProcessNeeds(),
      ...(typeof data.processNeeds === 'object' && data.processNeeds
        ? (data.processNeeds as ProcessNeeds)
        : {}),
    },
    notes: typeof data.notes === 'string' ? data.notes : '',
  };
}

function normalizeAssignment(
  id: string,
  data: Record<string, unknown>
): DailyAssignment {
  return {
    id,
    date: typeof data.date === 'string' ? data.date : getTodayKey(),
    siteId: typeof data.siteId === 'string' ? data.siteId : SITE_ID,
    workerAssignments:
      typeof data.workerAssignments === 'object' && data.workerAssignments
        ? (data.workerAssignments as WorkerAssignmentMap)
        : {},
    notes: typeof data.notes === 'string' ? data.notes : '',
  };
}

function getTopSkillLabel(worker: Worker): string {
  const ranked = PROCESS_MASTER.map((process) => ({
    label: process.label,
    level: worker.skillLevels[process.key] ?? 0,
  }))
    .filter((item) => item.level > 0)
    .sort((a, b) => b.level - a.level);

  if (ranked.length === 0) return '未対応';

  const max = ranked[0].level;
  return ranked
    .filter((item) => item.level === max)
    .map((item) => item.label)
    .join(' / ');
}

function getAssignedProcessLabel(processKey: ProcessKey | ''): string {
  if (!processKey) return '未配置';
  return PROCESS_MASTER.find((process) => process.key === processKey)?.label ?? '未配置';
}

function getComparisonTheme(need: number, actual: number) {
  const shortage = Math.max(need - actual, 0);
  const surplus = Math.max(actual - need, 0);

  if (shortage > 0) {
    return {
      background: '#fef2f2',
      border: '#fca5a5',
      badgeBg: '#fee2e2',
      badgeColor: '#b91c1c',
      statusLabel: `${shortage}名不足`,
    };
  }

  if (surplus > 0) {
    return {
      background: '#eff6ff',
      border: '#93c5fd',
      badgeBg: '#dbeafe',
      badgeColor: '#1d4ed8',
      statusLabel: `${surplus}名余剰`,
    };
  }

  return {
    background: '#f0fdf4',
    border: '#86efac',
    badgeBg: '#dcfce7',
    badgeColor: '#15803d',
    statusLabel: '充足',
  };
}

export default function DashboardPage() {
  const todayKey = getTodayKey();
  const requirementDocId = getRequirementDocId(SITE_ID, todayKey);
  const assignmentDocId = getAssignmentDocId(SITE_ID, todayKey);

  const [workers, setWorkers] = useState<Worker[]>([]);
  const [processNeeds, setProcessNeeds] = useState<ProcessNeeds>(
    createEmptyProcessNeeds()
  );
  const [notes, setNotes] = useState('');
  const [workerAssignments, setWorkerAssignments] = useState<WorkerAssignmentMap>({});
  const [assignmentNotes, setAssignmentNotes] = useState('');
  const [loadingWorkers, setLoadingWorkers] = useState(true);
  const [loadingRequirement, setLoadingRequirement] = useState(true);
  const [loadingAssignments, setLoadingAssignments] = useState(true);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [message, setMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, 'workers'),
      (snapshot) => {
        const nextWorkers = snapshot.docs
          .map((snap) =>
            normalizeWorker(snap.id, snap.data() as Record<string, unknown>)
          )
          .filter((worker) => worker.siteId === SITE_ID)
          .sort((a, b) => a.name.localeCompare(b.name, 'ja'));

        setWorkers(nextWorkers);
        setLoadingWorkers(false);
      },
      (error) => {
        setErrorMessage(getErrorMessage(error));
        setLoadingWorkers(false);
      }
    );

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const unsubscribe = onSnapshot(
      doc(db, 'dailyRequirements', requirementDocId),
      (snapshot) => {
        if (snapshot.exists()) {
          const requirement = normalizeRequirement(
            snapshot.id,
            snapshot.data() as Record<string, unknown>
          );
          setProcessNeeds(requirement.processNeeds);
          setNotes(requirement.notes);
        } else {
          setProcessNeeds(createEmptyProcessNeeds());
          setNotes('');
        }
        setLoadingRequirement(false);
      },
      (error) => {
        setErrorMessage(getErrorMessage(error));
        setLoadingRequirement(false);
      }
    );

    return () => unsubscribe();
  }, [requirementDocId]);

  useEffect(() => {
    const unsubscribe = onSnapshot(
      doc(db, 'dailyAssignments', assignmentDocId),
      (snapshot) => {
        if (snapshot.exists()) {
          const assignment = normalizeAssignment(
            snapshot.id,
            snapshot.data() as Record<string, unknown>
          );
          setWorkerAssignments(assignment.workerAssignments);
          setAssignmentNotes(assignment.notes);
        } else {
          setWorkerAssignments({});
          setAssignmentNotes('');
        }
        setLoadingAssignments(false);
      },
      (error) => {
        setErrorMessage(getErrorMessage(error));
        setLoadingAssignments(false);
      }
    );

    return () => unsubscribe();
  }, [assignmentDocId]);

  const activeWorkers = useMemo(
    () => workers.filter((worker) => worker.active),
    [workers]
  );

  const availableByProcess = useMemo(() => {
    const result = createEmptyProcessNeeds();

    PROCESS_MASTER.forEach((process) => {
      result[process.key] = activeWorkers.filter(
        (worker) => (worker.skillLevels[process.key] ?? 0) >= 1
      ).length;
    });

    return result;
  }, [activeWorkers]);

  const experiencedByProcess = useMemo(() => {
    const result = createEmptyProcessNeeds();

    PROCESS_MASTER.forEach((process) => {
      result[process.key] = activeWorkers.filter(
        (worker) => (worker.skillLevels[process.key] ?? 0) >= 2
      ).length;
    });

    return result;
  }, [activeWorkers]);

  const actualAssignedByProcess = useMemo(() => {
    const result = createEmptyProcessNeeds();

    activeWorkers.forEach((worker) => {
      const assignedProcess = workerAssignments[worker.id];
      if (assignedProcess) {
        result[assignedProcess] += 1;
      }
    });

    return result;
  }, [activeWorkers, workerAssignments]);

  const unassignedWorkers = useMemo(
    () => activeWorkers.filter((worker) => !workerAssignments[worker.id]),
    [activeWorkers, workerAssignments]
  );

  const comparisonRows = useMemo(() => {
    return PROCESS_MASTER.map((process) => {
      const need = processNeeds[process.key] ?? 0;
      const available = availableByProcess[process.key] ?? 0;
      const actual = actualAssignedByProcess[process.key] ?? 0;
      const shortage = Math.max(need - actual, 0);
      const surplus = Math.max(actual - need, 0);

      return {
        ...process,
        need,
        available,
        actual,
        shortage,
        surplus,
      };
    });
  }, [processNeeds, availableByProcess, actualAssignedByProcess]);

  const totalNeed = useMemo(
    () => Object.values(processNeeds).reduce((sum, value) => sum + value, 0),
    [processNeeds]
  );

  const totalActual = useMemo(
    () => Object.values(actualAssignedByProcess).reduce((sum, value) => sum + value, 0),
    [actualAssignedByProcess]
  );

  const totalShortage = useMemo(
    () => comparisonRows.reduce((sum, row) => sum + row.shortage, 0),
    [comparisonRows]
  );

  const topShortage = useMemo(() => {
    return [...comparisonRows]
      .filter((row) => row.shortage > 0)
      .sort((a, b) => b.shortage - a.shortage)[0];
  }, [comparisonRows]);

  const recommendedWorkers = useMemo(() => {
    if (!topShortage) return [];

    const unassignedSkilled = unassignedWorkers.filter(
      (worker) => (worker.skillLevels[topShortage.key] ?? 0) >= 2
    );

    if (unassignedSkilled.length > 0) {
      return unassignedSkilled.slice(0, 5);
    }

    return activeWorkers
      .filter((worker) => (worker.skillLevels[topShortage.key] ?? 0) >= 2)
      .slice(0, 5);
  }, [activeWorkers, topShortage, unassignedWorkers]);

  const handleNeedChange = (key: ProcessKey, value: string) => {
    const parsed = Number(value);
    setProcessNeeds((prev) => ({
      ...prev,
      [key]: Number.isNaN(parsed) ? 0 : Math.max(0, Math.floor(parsed)),
    }));
  };

  const handleSaveRequirement = async () => {
    setSaving(true);
    setMessage('');
    setErrorMessage('');

    try {
      await setDoc(
        doc(db, 'dailyRequirements', requirementDocId),
        {
          date: todayKey,
          siteId: SITE_ID,
          processNeeds,
          notes,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      setMessage('今日の必要人数を保存しました。');
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const handleSeedDemoData = async () => {
    setSeeding(true);
    setMessage('');
    setErrorMessage('');

    try {
      const batch = writeBatch(db);

      const demoWorkers = [
        {
          id: 'worker_demo_001',
          name: '佐藤 花子',
          employeeType: 'part_time' as const,
          siteId: SITE_ID,
          active: true,
          skillLevels: {
            receiving: 2,
            putaway: 1,
            picking: 3,
            packing: 2,
            shipping: 1,
            returns: 0,
          },
          memo: '午前勤務中心',
        },
        {
          id: 'worker_demo_002',
          name: '田中 恒一',
          employeeType: 'full_time' as const,
          siteId: SITE_ID,
          active: true,
          skillLevels: {
            receiving: 3,
            putaway: 2,
            picking: 1,
            packing: 1,
            shipping: 2,
            returns: 1,
          },
          memo: 'リーダー候補',
        },
        {
          id: 'worker_demo_003',
          name: '鈴木 未来',
          employeeType: 'temp' as const,
          siteId: SITE_ID,
          active: true,
          skillLevels: {
            receiving: 0,
            putaway: 1,
            picking: 2,
            packing: 3,
            shipping: 1,
            returns: 0,
          },
          memo: '梱包強め',
        },
        {
          id: 'worker_demo_004',
          name: '山田 大樹',
          employeeType: 'part_time' as const,
          siteId: SITE_ID,
          active: true,
          skillLevels: {
            receiving: 1,
            putaway: 2,
            picking: 2,
            packing: 1,
            shipping: 0,
            returns: 1,
          },
          memo: '午後勤務可',
        },
        {
          id: 'worker_demo_005',
          name: '中村 由佳',
          employeeType: 'part_time' as const,
          siteId: SITE_ID,
          active: true,
          skillLevels: {
            receiving: 0,
            putaway: 0,
            picking: 1,
            packing: 2,
            shipping: 2,
            returns: 1,
          },
          memo: '出荷・梱包中心',
        },
        {
          id: 'worker_demo_006',
          name: '高橋 慎',
          employeeType: 'full_time' as const,
          siteId: SITE_ID,
          active: true,
          skillLevels: {
            receiving: 2,
            putaway: 2,
            picking: 2,
            packing: 2,
            shipping: 2,
            returns: 2,
          },
          memo: '全工程対応',
        },
      ];

      demoWorkers.forEach((worker) => {
        batch.set(doc(db, 'workers', worker.id), {
          name: worker.name,
          employeeType: worker.employeeType,
          siteId: worker.siteId,
          active: worker.active,
          skillLevels: worker.skillLevels,
          memo: worker.memo,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      batch.set(doc(db, 'dailyRequirements', requirementDocId), {
        date: todayKey,
        siteId: SITE_ID,
        processNeeds: {
          receiving: 3,
          putaway: 4,
          picking: 8,
          packing: 6,
          shipping: 3,
          returns: 1,
        },
        notes: '午前は入荷、午後は梱包を厚めにしたい日です。',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await batch.commit();

      setMessage('サンプルデータを投入しました。');
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setSeeding(false);
    }
  };

  const isLoading = loadingWorkers || loadingRequirement || loadingAssignments;

  return (
    <div className="page">
      <div className="container">
        <header className="hero">
          <div>
            <p className="eyebrow">FIREBASE × FIRESTORE DASHBOARD</p>
            <h1>人員配置ダッシュボード</h1>
            <p className="hero-text">
              必要人数と配置確定の結果をまとめて確認できます。
            </p>
          </div>

          <div className="hero-actions">
            <button
              className="button button-secondary"
              onClick={handleSeedDemoData}
              disabled={seeding}
            >
              {seeding ? '投入中...' : 'サンプルデータ投入'}
            </button>

            <button
              className="button button-primary"
              onClick={handleSaveRequirement}
              disabled={saving}
            >
              {saving ? '保存中...' : '必要人数を保存'}
            </button>
          </div>
        </header>

        {message && <div className="message success">{message}</div>}
        {errorMessage && <div className="message error">{errorMessage}</div>}

        <section className="stats-grid">
          <div className="stat-card">
            <span className="stat-label">必要人数合計</span>
            <strong className="stat-value">{totalNeed}</strong>
          </div>

          <div className="stat-card">
            <span className="stat-label">実配置人数合計</span>
            <strong className="stat-value">{totalActual}</strong>
          </div>

          <div className="stat-card warning">
            <span className="stat-label">不足人数合計</span>
            <strong className="stat-value">{totalShortage}</strong>
          </div>

          <div className="stat-card">
            <span className="stat-label">未配置スタッフ数</span>
            <strong className="stat-value">{unassignedWorkers.length}</strong>
          </div>
        </section>

        <section className="two-column">
          <div className="card">
            <div className="card-header">
              <h2>今日の必要人数入力</h2>
              <span className="chip">{todayKey}</span>
            </div>

            {isLoading ? (
              <p className="muted">読み込み中...</p>
            ) : (
              <>
                <div className="needs-grid">
                  {PROCESS_MASTER.map((process) => (
                    <label key={process.key} className="field">
                      <span>{process.label}</span>
                      <input
                        type="number"
                        min="0"
                        value={processNeeds[process.key]}
                        onChange={(e) =>
                          handleNeedChange(process.key, e.target.value)
                        }
                      />
                    </label>
                  ))}
                </div>

                <label className="field">
                  <span>必要人数メモ</span>
                  <textarea
                    rows={4}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="午前は入荷多め、午後は梱包強化 など"
                  />
                </label>
              </>
            )}
          </div>

          <div className="card">
            <div className="card-header">
              <h2>不足工程への候補</h2>
              <span className="chip">自走可優先</span>
            </div>

            {topShortage ? (
              <>
                <p className="muted" style={{ marginTop: 0 }}>
                  最優先不足工程: {topShortage.label}（{topShortage.shortage}名不足）
                </p>

                {recommendedWorkers.length > 0 ? (
                  <ul className="candidate-list">
                    {recommendedWorkers.map((worker) => (
                      <li key={worker.id}>
                        <strong>{worker.name}</strong>
                        <span>
                          スキル:
                          {skillLevelLabels[
                            worker.skillLevels[topShortage.key] ?? 0
                          ]}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted">候補者がまだ見つかっていません。</p>
                )}
              </>
            ) : (
              <p className="muted">現在、不足工程はありません。</p>
            )}
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <h2>必要人数 vs 実配置</h2>
            <span className="chip">配置確定の結果を反映</span>
          </div>

          {isLoading ? (
            <p className="muted">読み込み中...</p>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: 16,
              }}
            >
              {comparisonRows.map((row) => {
                const theme = getComparisonTheme(row.need, row.actual);

                return (
                  <div
                    key={row.key}
                    style={{
                      background: theme.background,
                      border: `2px solid ${theme.border}`,
                      borderRadius: 20,
                      padding: 18,
                      boxShadow: '0 8px 18px rgba(15, 23, 42, 0.04)',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 10,
                        marginBottom: 14,
                      }}
                    >
                      <h3
                        style={{
                          margin: 0,
                          fontSize: 18,
                          color: '#0f172a',
                        }}
                      >
                        {row.label}
                      </h3>

                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          padding: '6px 10px',
                          borderRadius: 999,
                          background: theme.badgeBg,
                          color: theme.badgeColor,
                          fontWeight: 700,
                          fontSize: 12,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {theme.statusLabel}
                      </span>
                    </div>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr',
                        gap: 12,
                        marginBottom: 14,
                      }}
                    >
                      <div
                        style={{
                          background: '#ffffffaa',
                          borderRadius: 16,
                          padding: 14,
                          border: '1px solid rgba(148,163,184,0.2)',
                        }}
                      >
                        <div
                          style={{
                            fontSize: 12,
                            color: '#64748b',
                            marginBottom: 6,
                          }}
                        >
                          必要人数
                        </div>
                        <strong
                          style={{
                            fontSize: 28,
                            lineHeight: 1.1,
                            color: '#0f172a',
                          }}
                        >
                          {row.need}
                        </strong>
                      </div>

                      <div
                        style={{
                          background: '#ffffffaa',
                          borderRadius: 16,
                          padding: 14,
                          border: '1px solid rgba(148,163,184,0.2)',
                        }}
                      >
                        <div
                          style={{
                            fontSize: 12,
                            color: '#64748b',
                            marginBottom: 6,
                          }}
                        >
                          実配置
                        </div>
                        <strong
                          style={{
                            fontSize: 28,
                            lineHeight: 1.1,
                            color: '#0f172a',
                          }}
                        >
                          {row.actual}
                        </strong>
                      </div>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: 12,
                        fontSize: 13,
                        color: '#475569',
                      }}
                    >
                      <span>不足 {row.shortage}</span>
                      <span>余剰 {row.surplus}</span>
                      <span>対応可 {row.available}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-header">
            <h2>未配置スタッフ</h2>
            <span className="chip">本日</span>
          </div>

          {unassignedWorkers.length === 0 ? (
            <p className="muted">未配置スタッフはいません。</p>
          ) : (
            <ul className="candidate-list">
              {unassignedWorkers.map((worker) => (
                <li key={worker.id}>
                  <strong>{worker.name}</strong>
                  <span>得意工程: {getTopSkillLabel(worker)}</span>
                </li>
              ))}
            </ul>
          )}

          {assignmentNotes && (
            <div className="foot-note">
              <p>配置メモ: {assignmentNotes}</p>
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-header">
            <h2>スタッフ一覧</h2>
            <span className="chip">現在配置つき</span>
          </div>

          <div className="legend">
            <span>スキル凡例:</span>
            <span className="skill-badge level-0">-</span>
            <span className="skill-badge level-1">補助可</span>
            <span className="skill-badge level-2">自走可</span>
            <span className="skill-badge level-3">指導可</span>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>名前</th>
                  <th>雇用区分</th>
                  <th>稼働</th>
                  {PROCESS_MASTER.map((process) => (
                    <th key={process.key}>{process.label}</th>
                  ))}
                  <th>メモ</th>
                  <th>現在配置</th>
                </tr>
              </thead>
              <tbody>
                {workers.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="empty-cell">
                      スタッフがまだいません。まずは「サンプルデータ投入」を押してください。
                    </td>
                  </tr>
                ) : (
                  workers.map((worker) => (
                    <tr key={worker.id}>
                      <td>{worker.name}</td>
                      <td>{employeeTypeLabels[worker.employeeType]}</td>
                      <td>
                        <span className={worker.active ? 'safe' : 'muted'}>
                          {worker.active ? '稼働中' : '停止'}
                        </span>
                      </td>
                      {PROCESS_MASTER.map((process) => (
                        <td key={process.key}>
                          <span
                            className={`skill-badge level-${
                              worker.skillLevels[process.key] ?? 0
                            }`}
                          >
                            {skillLevelLabels[worker.skillLevels[process.key] ?? 0]}
                          </span>
                        </td>
                      ))}
                      <td>{worker.memo || '-'}</td>
                      <td>
                        <span className={workerAssignments[worker.id] ? 'safe' : 'danger'}>
                          {getAssignedProcessLabel(workerAssignments[worker.id] ?? '')}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <h2>自走可人数の目安</h2>
            <span className="chip">工程別</span>
          </div>

          <div className="summary-list">
            {PROCESS_MASTER.map((process) => (
              <div key={process.key} className="summary-row">
                <div className="summary-name">{process.label}</div>
                <div className="summary-meta">
                  <span>自走可以上 {experiencedByProcess[process.key]}名</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}