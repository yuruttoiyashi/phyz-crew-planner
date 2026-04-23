import { useEffect, useMemo, useState, type DragEvent } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  createEmptyProcessNeeds,
  createEmptySkillLevels,
  PROCESS_MASTER,
  type ProcessKey,
} from '../constants/processes';
import { db } from '../lib/firebase';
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

const processBoardThemes: Record<
  ProcessKey,
  { background: string; border: string; badgeBg: string; badgeColor: string }
> = {
  receiving: {
    background: '#eff6ff',
    border: '#93c5fd',
    badgeBg: '#dbeafe',
    badgeColor: '#1d4ed8',
  },
  putaway: {
    background: '#f0fdf4',
    border: '#86efac',
    badgeBg: '#dcfce7',
    badgeColor: '#15803d',
  },
  picking: {
    background: '#fff7ed',
    border: '#fdba74',
    badgeBg: '#ffedd5',
    badgeColor: '#c2410c',
  },
  packing: {
    background: '#fdf2f8',
    border: '#f9a8d4',
    badgeBg: '#fce7f3',
    badgeColor: '#be185d',
  },
  shipping: {
    background: '#f5f3ff',
    border: '#c4b5fd',
    badgeBg: '#ede9fe',
    badgeColor: '#6d28d9',
  },
  returns: {
    background: '#fefce8',
    border: '#fde047',
    badgeBg: '#fef9c3',
    badgeColor: '#a16207',
  },
};

const unassignedTheme = {
  background: '#f8fafc',
  border: '#cbd5e1',
  badgeBg: '#e2e8f0',
  badgeColor: '#475569',
};

type DropZoneKey = ProcessKey | 'unassigned' | null;
type QuickDropKey = ProcessKey | '';

function getTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getAssignmentDocId(siteId: string, date: string): string {
  return `${siteId}_${date}`;
}

function getRequirementDocId(siteId: string, date: string): string {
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

function getProcessLabel(processKey: ProcessKey | ''): string {
  if (!processKey) return '未配置';

  return (
    PROCESS_MASTER.find((process) => process.key === processKey)?.label ??
    '未配置'
  );
}

function getBoardStyle(
  background: string,
  border: string,
  isActiveDropZone: boolean
) {
  return {
    background,
    border: `2px solid ${isActiveDropZone ? '#334155' : border}`,
    borderRadius: 20,
    padding: 16,
    minHeight: 240,
    boxShadow: isActiveDropZone
      ? '0 0 0 4px rgba(51,65,85,0.12)'
      : '0 8px 18px rgba(15, 23, 42, 0.04)',
    transition: '0.15s ease',
  } as const;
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

export default function AssignmentPage() {
  const todayKey = getTodayKey();
  const assignmentDocId = getAssignmentDocId(SITE_ID, todayKey);
  const requirementDocId = getRequirementDocId(SITE_ID, todayKey);

  const [workers, setWorkers] = useState<Worker[]>([]);
  const [workerAssignments, setWorkerAssignments] =
    useState<WorkerAssignmentMap>({});
  const [processNeeds, setProcessNeeds] = useState<ProcessNeeds>(
    createEmptyProcessNeeds()
  );
  const [notes, setNotes] = useState('');
  const [loadingWorkers, setLoadingWorkers] = useState(true);
  const [loadingAssignments, setLoadingAssignments] = useState(true);
  const [loadingRequirements, setLoadingRequirements] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [draggedWorkerId, setDraggedWorkerId] = useState<string | null>(null);
  const [activeDropZone, setActiveDropZone] = useState<DropZoneKey>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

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
      doc(db, 'dailyAssignments', assignmentDocId),
      (snapshot) => {
        if (snapshot.exists()) {
          const assignment = normalizeAssignment(
            snapshot.id,
            snapshot.data() as Record<string, unknown>
          );
          setWorkerAssignments(assignment.workerAssignments);
          setNotes(assignment.notes);
        } else {
          setWorkerAssignments({});
          setNotes('');
        }

        setLoadingAssignments(false);
        setHasUnsavedChanges(false);
      },
      (error) => {
        setErrorMessage(getErrorMessage(error));
        setLoadingAssignments(false);
      }
    );

    return () => unsubscribe();
  }, [assignmentDocId]);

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
        } else {
          setProcessNeeds(createEmptyProcessNeeds());
        }

        setLoadingRequirements(false);
      },
      (error) => {
        setErrorMessage(getErrorMessage(error));
        setLoadingRequirements(false);
      }
    );

    return () => unsubscribe();
  }, [requirementDocId]);

  useEffect(() => {
    if (!draggedWorkerId) return;

    const threshold = 140;
    const speed = 18;

    const handleWindowDragOver = (event: Event) => {
      const e = event as globalThis.DragEvent;
      const clientY = e.clientY;
      const viewportHeight = window.innerHeight;

      if (clientY < threshold) {
        window.scrollBy(0, -speed);
      } else if (viewportHeight - clientY < threshold) {
        window.scrollBy(0, speed);
      }
    };

    window.addEventListener('dragover', handleWindowDragOver);

    return () => {
      window.removeEventListener('dragover', handleWindowDragOver);
    };
  }, [draggedWorkerId]);

  const activeWorkers = useMemo(
    () => workers.filter((worker) => worker.active),
    [workers]
  );

  const inactiveWorkers = useMemo(
    () => workers.filter((worker) => !worker.active),
    [workers]
  );

  const assignedByProcess = useMemo(() => {
    const result = PROCESS_MASTER.reduce<Record<ProcessKey, number>>(
      (acc, process) => {
        acc[process.key] = 0;
        return acc;
      },
      {} as Record<ProcessKey, number>
    );

    activeWorkers.forEach((worker) => {
      const assignedProcess = workerAssignments[worker.id];
      if (assignedProcess) {
        result[assignedProcess] += 1;
      }
    });

    return result;
  }, [activeWorkers, workerAssignments]);

  const groupedWorkersByProcess = useMemo(() => {
    const result = PROCESS_MASTER.reduce<Record<ProcessKey, Worker[]>>(
      (acc, process) => {
        acc[process.key] = [];
        return acc;
      },
      {} as Record<ProcessKey, Worker[]>
    );

    activeWorkers.forEach((worker) => {
      const assignedProcess = workerAssignments[worker.id];
      if (assignedProcess) {
        result[assignedProcess].push(worker);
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
      const actual = assignedByProcess[process.key] ?? 0;
      const shortage = Math.max(need - actual, 0);
      const surplus = Math.max(actual - need, 0);

      return {
        ...process,
        need,
        actual,
        shortage,
        surplus,
      };
    });
  }, [processNeeds, assignedByProcess]);

  const totalNeed = useMemo(
    () => Object.values(processNeeds).reduce((sum, value) => sum + value, 0),
    [processNeeds]
  );

  const totalActual = useMemo(
    () =>
      Object.values(assignedByProcess).reduce((sum, value) => sum + value, 0),
    [assignedByProcess]
  );

  const totalShortage = useMemo(
    () => comparisonRows.reduce((sum, row) => sum + row.shortage, 0),
    [comparisonRows]
  );

  const handleAssignmentChange = (workerId: string, value: string) => {
    setWorkerAssignments((prev) => ({
      ...prev,
      [workerId]: value as ProcessKey | '',
    }));
    setHasUnsavedChanges(true);
    setMessage('');
  };

  const saveAssignments = async () => {
    setSaving(true);
    setMessage('');
    setErrorMessage('');

    try {
      await setDoc(
        doc(db, 'dailyAssignments', assignmentDocId),
        {
          date: todayKey,
          siteId: SITE_ID,
          workerAssignments,
          notes,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      setMessage('今日の配置を保存しました。ダッシュボードにも反映されます。');
      setHasUnsavedChanges(false);
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const handleDragStart = (workerId: string) => {
    setDraggedWorkerId(workerId);
    setMessage('');
    setErrorMessage('');
  };

  const handleDragEnd = () => {
    setDraggedWorkerId(null);
    setActiveDropZone(null);
  };

  const handleDragOver = (
    event: DragEvent<HTMLDivElement>,
    zone: DropZoneKey
  ) => {
    event.preventDefault();
    setActiveDropZone(zone);
  };

  const handleDropToProcess = (
    event: DragEvent<HTMLDivElement>,
    processKey: ProcessKey
  ) => {
    event.preventDefault();

    if (!draggedWorkerId) return;

    setWorkerAssignments((prev) => ({
      ...prev,
      [draggedWorkerId]: processKey,
    }));

    setDraggedWorkerId(null);
    setActiveDropZone(null);
    setHasUnsavedChanges(true);
    setMessage('');
  };

  const handleDropToUnassigned = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();

    if (!draggedWorkerId) return;

    setWorkerAssignments((prev) => ({
      ...prev,
      [draggedWorkerId]: '',
    }));

    setDraggedWorkerId(null);
    setActiveDropZone(null);
    setHasUnsavedChanges(true);
    setMessage('');
  };

  const handleQuickDrop = (processKey: QuickDropKey) => {
    if (!draggedWorkerId) return;

    setWorkerAssignments((prev) => ({
      ...prev,
      [draggedWorkerId]: processKey,
    }));

    setDraggedWorkerId(null);
    setActiveDropZone(null);
    setHasUnsavedChanges(true);
    setMessage('');
  };

  const renderWorkerCard = (worker: Worker) => (
    <div
      key={worker.id}
      draggable
      onDragStart={() => handleDragStart(worker.id)}
      onDragEnd={handleDragEnd}
      style={{
        background: '#ffffff',
        border: '1px solid rgba(148,163,184,0.25)',
        borderRadius: 16,
        padding: 12,
        cursor: 'grab',
        opacity: draggedWorkerId === worker.id ? 0.55 : 1,
      }}
      title="ドラッグして別の工程へ移動"
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          gap: 10,
          marginBottom: 6,
        }}
      >
        <strong>{worker.name}</strong>
        <span
          style={{
            fontSize: 12,
            color: '#475569',
            whiteSpace: 'nowrap',
          }}
        >
          {employeeTypeLabels[worker.employeeType]}
        </span>
      </div>

      <div
        style={{
          fontSize: 13,
          color: '#475569',
          marginBottom: worker.memo ? 6 : 0,
        }}
      >
        得意工程: {getTopSkillLabel(worker)}
      </div>

      {worker.memo && (
        <div
          style={{
            fontSize: 12,
            color: '#64748b',
          }}
        >
          メモ: {worker.memo}
        </div>
      )}
    </div>
  );

  const isLoading =
    loadingWorkers || loadingAssignments || loadingRequirements;

  return (
    <div className="page" style={{ paddingBottom: 140 }}>
      <div className="container">
        <header className="hero">
          <div>
            <p className="eyebrow">FIREBASE × FIRESTORE ASSIGNMENT</p>
            <h1>配置確定</h1>
            <p className="hero-text">
              必要人数と実配置人数を見ながら配置し、最後に保存してください。
            </p>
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
            <span className="stat-label">未配置スタッフ</span>
            <strong className="stat-value">{unassignedWorkers.length}</strong>
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <h2>必要人数 vs 実配置ボード</h2>
            <span className="chip">不足が色でわかる</span>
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
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-header">
            <h2>工程ごとの色分けボード</h2>
            <span className="chip">ドラッグ&ドロップ対応</span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: 16,
            }}
          >
            {PROCESS_MASTER.map((process) => {
              const theme = processBoardThemes[process.key];
              const assignedWorkersInProcess =
                groupedWorkersByProcess[process.key];
              const isActive = activeDropZone === process.key;

              return (
                <div
                  key={process.key}
                  onDragOver={(e) => handleDragOver(e, process.key)}
                  onDrop={(e) => handleDropToProcess(e, process.key)}
                  onDragLeave={() => setActiveDropZone(null)}
                  style={getBoardStyle(
                    theme.background,
                    theme.border,
                    isActive
                  )}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 12,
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
                      {process.label}
                    </h3>

                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minWidth: 60,
                        padding: '6px 10px',
                        borderRadius: 999,
                        background: theme.badgeBg,
                        color: theme.badgeColor,
                        fontWeight: 700,
                        fontSize: 12,
                      }}
                    >
                      {assignedByProcess[process.key]}名
                    </span>
                  </div>

                  {assignedWorkersInProcess.length === 0 ? (
                    <div
                      style={{
                        borderRadius: 16,
                        border: '1px dashed rgba(100,116,139,0.4)',
                        padding: 14,
                        background: '#ffffffaa',
                        color: '#64748b',
                        fontSize: 14,
                      }}
                    >
                      まだ配置されていません
                    </div>
                  ) : (
                    <div
                      style={{
                        display: 'grid',
                        gap: 10,
                      }}
                    >
                      {assignedWorkersInProcess.map(renderWorkerCard)}
                    </div>
                  )}
                </div>
              );
            })}

            <div
              onDragOver={(e) => handleDragOver(e, 'unassigned')}
              onDrop={handleDropToUnassigned}
              onDragLeave={() => setActiveDropZone(null)}
              style={getBoardStyle(
                unassignedTheme.background,
                unassignedTheme.border,
                activeDropZone === 'unassigned'
              )}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12,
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
                  未配置
                </h3>

                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minWidth: 60,
                    padding: '6px 10px',
                    borderRadius: 999,
                    background: unassignedTheme.badgeBg,
                    color: unassignedTheme.badgeColor,
                    fontWeight: 700,
                    fontSize: 12,
                  }}
                >
                  {unassignedWorkers.length}名
                </span>
              </div>

              {unassignedWorkers.length === 0 ? (
                <div
                  style={{
                    borderRadius: 16,
                    border: '1px dashed rgba(100,116,139,0.4)',
                    padding: 14,
                    background: '#ffffffaa',
                    color: '#64748b',
                    fontSize: 14,
                  }}
                >
                  未配置スタッフはいません
                </div>
              ) : (
                <div
                  style={{
                    display: 'grid',
                    gap: 10,
                  }}
                >
                  {unassignedWorkers.map(renderWorkerCard)}
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="two-column">
          <div className="card">
            <div className="card-header">
              <h2>スタッフ別 配置入力</h2>
              <span className="chip">プルダウンでも変更可</span>
            </div>

            {isLoading ? (
              <p className="muted">読み込み中...</p>
            ) : activeWorkers.length === 0 ? (
              <p className="muted">稼働中スタッフがいません。</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>名前</th>
                      <th>雇用区分</th>
                      <th>得意工程</th>
                      <th>現在の配置</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeWorkers.map((worker) => (
                      <tr key={worker.id}>
                        <td>{worker.name}</td>
                        <td>{employeeTypeLabels[worker.employeeType]}</td>
                        <td>{getTopSkillLabel(worker)}</td>
                        <td>
                          <select
                            value={workerAssignments[worker.id] ?? ''}
                            onChange={(e) =>
                              handleAssignmentChange(worker.id, e.target.value)
                            }
                            style={{
                              width: '100%',
                              border: '1px solid #d1d5db',
                              background: '#fff',
                              borderRadius: 14,
                              padding: '10px 12px',
                              outline: 'none',
                            }}
                          >
                            <option value="">未配置</option>
                            {PROCESS_MASTER.map((process) => (
                              <option key={process.key} value={process.key}>
                                {process.label}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <label className="field" style={{ marginTop: 16 }}>
              <span>配置メモ</span>
              <textarea
                rows={4}
                value={notes}
                onChange={(e) => {
                  setNotes(e.target.value);
                  setHasUnsavedChanges(true);
                  setMessage('');
                }}
                placeholder="午前は入荷優先、午後は梱包増員 など"
              />
            </label>
          </div>

          <div className="card">
            <div className="card-header">
              <h2>配置結果一覧</h2>
              <span className="chip">{todayKey}</span>
            </div>

            {isLoading ? (
              <p className="muted">読み込み中...</p>
            ) : activeWorkers.length === 0 ? (
              <p className="muted">表示できるスタッフがいません。</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>名前</th>
                      <th>雇用区分</th>
                      <th>配置結果</th>
                      <th>メモ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeWorkers.map((worker) => (
                      <tr key={worker.id}>
                        <td>{worker.name}</td>
                        <td>{employeeTypeLabels[worker.employeeType]}</td>
                        <td>
                          <span
                            className={
                              workerAssignments[worker.id] ? 'safe' : 'danger'
                            }
                          >
                            {getProcessLabel(workerAssignments[worker.id] ?? '')}
                          </span>
                        </td>
                        <td>{worker.memo || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {inactiveWorkers.length > 0 && (
              <div className="foot-note">
                <p>
                  停止中スタッフ:{' '}
                  {inactiveWorkers.map((worker) => worker.name).join(' / ')}
                </p>
              </div>
            )}
          </div>
        </section>
      </div>

      <div
        style={{
          position: 'fixed',
          left: 16,
          right: 16,
          bottom: 16,
          zIndex: 1200,
          display: 'grid',
          gap: 12,
        }}
      >
        {draggedWorkerId && (
          <div
            style={{
              background: 'rgba(15,23,42,0.92)',
              color: '#ffffff',
              borderRadius: 20,
              boxShadow: '0 18px 40px rgba(15, 23, 42, 0.22)',
              padding: 14,
              display: 'grid',
              gap: 10,
            }}
          >
            <div style={{ fontWeight: 700, fontSize: 14 }}>
              ドラッグ中：下の工程にそのままドロップできます
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                gap: 10,
              }}
            >
              {PROCESS_MASTER.map((process) => {
                const theme = processBoardThemes[process.key];

                return (
                  <div
                    key={process.key}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setActiveDropZone(process.key);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleQuickDrop(process.key);
                    }}
                    onDragLeave={() => setActiveDropZone(null)}
                    style={{
                      background: theme.background,
                      border: `2px solid ${
                        activeDropZone === process.key
                          ? '#334155'
                          : theme.border
                      }`,
                      color: '#0f172a',
                      borderRadius: 16,
                      padding: '12px 10px',
                      textAlign: 'center',
                      fontWeight: 700,
                      fontSize: 13,
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ marginBottom: 4 }}>{process.label}</div>
                    <div style={{ fontSize: 12, color: '#475569' }}>
                      実配置 {assignedByProcess[process.key]}名
                    </div>
                  </div>
                );
              })}

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setActiveDropZone('unassigned');
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  handleQuickDrop('');
                }}
                onDragLeave={() => setActiveDropZone(null)}
                style={{
                  background: unassignedTheme.background,
                  border: `2px solid ${
                    activeDropZone === 'unassigned'
                      ? '#334155'
                      : unassignedTheme.border
                  }`,
                  color: '#0f172a',
                  borderRadius: 16,
                  padding: '12px 10px',
                  textAlign: 'center',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                <div style={{ marginBottom: 4 }}>未配置</div>
                <div style={{ fontSize: 12, color: '#475569' }}>
                  {unassignedWorkers.length}名
                </div>
              </div>
            </div>
          </div>
        )}

        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e5e7eb',
            borderRadius: 20,
            boxShadow: '0 18px 40px rgba(15, 23, 42, 0.12)',
            padding: 16,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <div style={{ fontWeight: 700, marginBottom: 4 }}>配置の保存</div>
            <div style={{ fontSize: 14, color: '#64748b' }}>
              {hasUnsavedChanges
                ? '未保存の変更があります。保存するとダッシュボードに反映されます。'
                : '保存済みです。'}
            </div>
          </div>

          <button
            className="button button-primary"
            onClick={saveAssignments}
            disabled={saving || !hasUnsavedChanges}
          >
            {saving ? '保存中...' : '配置を確定して保存'}
          </button>
        </div>
      </div>
    </div>
  );
}