import { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  createEmptySkillLevels,
  PROCESS_MASTER,
  type ProcessKey,
} from '../constants/processes';
import type { Worker } from '../types/ops';

const SITE_ID = 'phyz-kawasaki-01';

const employeeTypeOptions: Array<{
  value: Worker['employeeType'];
  label: string;
}> = [
  { value: 'full_time', label: '正社員' },
  { value: 'part_time', label: 'パート' },
  { value: 'temp', label: '派遣' },
];

const skillLevelOptions = [
  { value: 0, label: '-' },
  { value: 1, label: '補助可' },
  { value: 2, label: '自走可' },
  { value: 3, label: '指導可' },
];

type FormState = {
  name: string;
  employeeType: Worker['employeeType'];
  active: boolean;
  memo: string;
  skillLevels: Record<ProcessKey, number>;
};

const initialFormState = (): FormState => ({
  name: '',
  employeeType: 'part_time',
  active: true,
  memo: '',
  skillLevels: createEmptySkillLevels(),
});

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

function toFormState(worker: Worker): FormState {
  return {
    name: worker.name,
    employeeType: worker.employeeType,
    active: worker.active,
    memo: worker.memo,
    skillLevels: {
      ...createEmptySkillLevels(),
      ...worker.skillLevels,
    },
  };
}

export default function StaffRegisterPage() {
  const [form, setForm] = useState<FormState>(initialFormState);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingWorkerId, setEditingWorkerId] = useState<string | null>(null);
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
        setLoading(false);
      },
      (error) => {
        setErrorMessage(getErrorMessage(error));
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  const activeCount = useMemo(
    () => workers.filter((worker) => worker.active).length,
    [workers]
  );

  const isEditMode = Boolean(editingWorkerId);

  const handleTextChange = (key: 'name' | 'memo', value: string) => {
    setForm((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  const handleEmployeeTypeChange = (value: Worker['employeeType']) => {
    setForm((prev) => ({
      ...prev,
      employeeType: value,
    }));
  };

  const handleActiveChange = (checked: boolean) => {
    setForm((prev) => ({
      ...prev,
      active: checked,
    }));
  };

  const handleSkillChange = (key: ProcessKey, value: string) => {
    const parsed = Number(value);

    setForm((prev) => ({
      ...prev,
      skillLevels: {
        ...prev.skillLevels,
        [key]: Number.isNaN(parsed) ? 0 : parsed,
      },
    }));
  };

  const resetForm = () => {
    setForm(initialFormState());
    setEditingWorkerId(null);
    setMessage('');
    setErrorMessage('');
  };

  const handleEdit = (worker: Worker) => {
    setForm(toFormState(worker));
    setEditingWorkerId(worker.id);
    setMessage('');
    setErrorMessage('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = async (worker: Worker) => {
    const confirmed = window.confirm(
      `「${worker.name}」を削除しますか？`
    );

    if (!confirmed) return;

    setDeletingId(worker.id);
    setMessage('');
    setErrorMessage('');

    try {
      await deleteDoc(doc(db, 'workers', worker.id));

      if (editingWorkerId === worker.id) {
        resetForm();
      }

      setMessage(`「${worker.name}」を削除しました。`);
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setDeletingId(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    setErrorMessage('');

    const trimmedName = form.name.trim();

    if (!trimmedName) {
      setSaving(false);
      setErrorMessage('名前を入力してください。');
      return;
    }

    try {
      if (editingWorkerId) {
        await updateDoc(doc(db, 'workers', editingWorkerId), {
          name: trimmedName,
          employeeType: form.employeeType,
          active: form.active,
          skillLevels: form.skillLevels,
          memo: form.memo.trim(),
          updatedAt: serverTimestamp(),
        });

        setMessage('スタッフ情報を更新しました。');
      } else {
        await addDoc(collection(db, 'workers'), {
          name: trimmedName,
          employeeType: form.employeeType,
          siteId: SITE_ID,
          active: form.active,
          skillLevels: form.skillLevels,
          memo: form.memo.trim(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        setMessage('スタッフを登録しました。');
      }

      setForm(initialFormState());
      setEditingWorkerId(null);
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page">
      <div className="container">
        <header className="hero">
          <div>
            <p className="eyebrow">FIREBASE × FIRESTORE STAFF FORM</p>
            <h1>{isEditMode ? 'スタッフ編集' : 'スタッフ登録'}</h1>
            <p className="hero-text">
              現場スタッフを登録し、工程ごとのスキルレベルを設定します。
              既存スタッフの編集・削除にも対応しています。
            </p>
          </div>

          <div
            style={{
              display: 'grid',
              gap: 12,
              minWidth: 220,
            }}
          >
            <div className="stat-card" style={{ padding: 16 }}>
              <span className="stat-label">登録スタッフ数</span>
              <strong className="stat-value">{workers.length}</strong>
            </div>

            <div className="stat-card" style={{ padding: 16 }}>
              <span className="stat-label">稼働中スタッフ数</span>
              <strong className="stat-value">{activeCount}</strong>
            </div>
          </div>
        </header>

        {message && <div className="message success">{message}</div>}
        {errorMessage && <div className="message error">{errorMessage}</div>}

        <section
          className="two-column"
          style={{ gridTemplateColumns: '1.1fr 0.9fr' }}
        >
          <div className="card">
            <div className="card-header">
              <h2>{isEditMode ? 'スタッフ情報編集' : 'スタッフ情報入力'}</h2>
              <span className="chip">
                {isEditMode ? '編集モード' : `拠点: ${SITE_ID}`}
              </span>
            </div>

            <form onSubmit={handleSubmit}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                  gap: 14,
                  marginBottom: 16,
                }}
              >
                <label className="field">
                  <span>名前</span>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => handleTextChange('name', e.target.value)}
                    placeholder="例: 佐藤 花子"
                  />
                </label>

                <label className="field">
                  <span>雇用区分</span>
                  <select
                    value={form.employeeType}
                    onChange={(e) =>
                      handleEmployeeTypeChange(
                        e.target.value as Worker['employeeType']
                      )
                    }
                    style={{
                      width: '100%',
                      border: '1px solid #d1d5db',
                      background: '#fff',
                      borderRadius: 14,
                      padding: '12px 14px',
                      outline: 'none',
                    }}
                  >
                    {employeeTypeOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  marginBottom: 20,
                  padding: '12px 14px',
                  borderRadius: 14,
                  background: '#f8fafc',
                  border: '1px solid #e5e7eb',
                }}
              >
                <input
                  id="active"
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => handleActiveChange(e.target.checked)}
                />
                <label htmlFor="active" style={{ fontWeight: 600 }}>
                  稼働中として登録する
                </label>
              </div>

              <div className="card" style={{ padding: 18, marginBottom: 18 }}>
                <div className="card-header" style={{ marginBottom: 14 }}>
                  <h2 style={{ fontSize: 18 }}>スキルレベル設定</h2>
                  <span className="chip">0〜3</span>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                    gap: 14,
                  }}
                >
                  {PROCESS_MASTER.map((process) => (
                    <label key={process.key} className="field">
                      <span>{process.label}</span>
                      <select
                        value={form.skillLevels[process.key]}
                        onChange={(e) =>
                          handleSkillChange(process.key, e.target.value)
                        }
                        style={{
                          width: '100%',
                          border: '1px solid #d1d5db',
                          background: '#fff',
                          borderRadius: 14,
                          padding: '12px 14px',
                          outline: 'none',
                        }}
                      >
                        {skillLevelOptions.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>

                <div className="foot-note">
                  <p>0: 未対応 / 1: 補助可 / 2: 自走可 / 3: 指導可</p>
                </div>
              </div>

              <label className="field" style={{ marginBottom: 18 }}>
                <span>メモ</span>
                <textarea
                  rows={4}
                  value={form.memo}
                  onChange={(e) => handleTextChange('memo', e.target.value)}
                  placeholder="午前勤務中心、梱包強め など"
                />
              </label>

              <div
                style={{
                  display: 'flex',
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <button
                  type="submit"
                  className="button button-primary"
                  disabled={saving}
                >
                  {saving
                    ? isEditMode
                      ? '更新中...'
                      : '登録中...'
                    : isEditMode
                    ? 'スタッフ情報を更新'
                    : 'スタッフを登録'}
                </button>

                <button
                  type="button"
                  className="button button-secondary"
                  onClick={resetForm}
                >
                  {isEditMode ? '編集をキャンセル' : '入力内容をリセット'}
                </button>
              </div>
            </form>
          </div>

          <div className="card">
            <div className="card-header">
              <h2>入力プレビュー</h2>
              <span className="chip">
                {isEditMode ? '編集中' : '現在の入力内容'}
              </span>
            </div>

            <div className="summary-list">
              <div className="summary-row">
                <div className="summary-name">名前</div>
                <div className="summary-meta">
                  <span>{form.name || '-'}</span>
                </div>
              </div>

              <div className="summary-row">
                <div className="summary-name">雇用区分</div>
                <div className="summary-meta">
                  <span>
                    {
                      employeeTypeOptions.find(
                        (option) => option.value === form.employeeType
                      )?.label
                    }
                  </span>
                </div>
              </div>

              <div className="summary-row">
                <div className="summary-name">稼働状態</div>
                <div className="summary-meta">
                  <span className={form.active ? 'safe' : 'muted'}>
                    {form.active ? '稼働中' : '停止'}
                  </span>
                </div>
              </div>

              {PROCESS_MASTER.map((process) => (
                <div key={process.key} className="summary-row">
                  <div className="summary-name">{process.label}</div>
                  <div className="summary-meta">
                    <span>
                      {
                        skillLevelOptions.find(
                          (option) =>
                            option.value === form.skillLevels[process.key]
                        )?.label
                      }
                    </span>
                  </div>
                </div>
              ))}

              <div className="summary-row">
                <div className="summary-name">メモ</div>
                <div className="summary-meta">
                  <span>{form.memo || '-'}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <h2>登録済みスタッフ一覧</h2>
            <span className="chip">拠点: {SITE_ID}</span>
          </div>

          {loading ? (
            <p className="muted">読み込み中...</p>
          ) : (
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
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {workers.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="empty-cell">
                        まだスタッフが登録されていません。
                      </td>
                    </tr>
                  ) : (
                    workers.map((worker) => (
                      <tr key={worker.id}>
                        <td>{worker.name}</td>
                        <td>
                          {
                            employeeTypeOptions.find(
                              (option) => option.value === worker.employeeType
                            )?.label
                          }
                        </td>
                        <td>
                          <span className={worker.active ? 'safe' : 'muted'}>
                            {worker.active ? '稼働中' : '停止'}
                          </span>
                        </td>
                        {PROCESS_MASTER.map((process) => (
                          <td key={process.key}>
                            {
                              skillLevelOptions.find(
                                (option) =>
                                  option.value ===
                                  (worker.skillLevels[process.key] ?? 0)
                              )?.label
                            }
                          </td>
                        ))}
                        <td>{worker.memo || '-'}</td>
                        <td>
                          <div
                            style={{
                              display: 'flex',
                              gap: 8,
                              flexWrap: 'wrap',
                            }}
                          >
                            <button
                              type="button"
                              className="button button-secondary"
                              style={{ padding: '8px 12px', fontSize: 13 }}
                              onClick={() => handleEdit(worker)}
                            >
                              編集
                            </button>

                            <button
                              type="button"
                              className="button"
                              style={{
                                padding: '8px 12px',
                                fontSize: 13,
                                background: '#fee2e2',
                                color: '#b91c1c',
                              }}
                              onClick={() => handleDelete(worker)}
                              disabled={deletingId === worker.id}
                            >
                              {deletingId === worker.id ? '削除中...' : '削除'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          <div className="foot-note">
            <p>編集した内容はダッシュボード画面の集計にも反映されます。</p>
            <p>削除すると、そのスタッフは一覧と集計対象から外れます。</p>
          </div>
        </section>
      </div>
    </div>
  );
}