import { useMemo, useState } from 'react';
import PortfolioLayout, {
  type PortfolioNavItem,
} from './components/PortfolioLayout';
import AssignmentPage from './pages/AssignmentPage';
import DashboardPage from './pages/DashboardPage';
import StaffRegisterPage from './pages/StaffRegisterPage';

type PageKey = 'dashboard' | 'staff-register' | 'assignment';

const navItems: PortfolioNavItem<PageKey>[] = [
  {
    key: 'dashboard',
    label: 'ダッシュボード',
    description: '必要人数・実配置・不足状況を一画面で可視化',
  },
  {
    key: 'staff-register',
    label: 'スタッフ管理',
    description: 'スタッフ情報と工程スキルを登録・編集・削除',
  },
  {
    key: 'assignment',
    label: '当日配置',
    description: 'ドラッグ&ドロップで工程配置を決めて保存',
  },
];

export default function App() {
  const [page, setPage] = useState<PageKey>('dashboard');

  const currentPageInfo = useMemo(
    () => navItems.find((item) => item.key === page),
    [page]
  );

  return (
    <PortfolioLayout<PageKey>
      appName="Phyz Crew Planner"
      appSubtitle="物流現場向け 人員配置・不足可視化アプリ"
      activePage={page}
      onChangePage={setPage}
      navItems={navItems}
      currentPageLabel={currentPageInfo?.label ?? ''}
      currentPageDescription={currentPageInfo?.description ?? ''}
    >
      {page === 'dashboard' && <DashboardPage />}
      {page === 'staff-register' && <StaffRegisterPage />}
      {page === 'assignment' && <AssignmentPage />}
    </PortfolioLayout>
  );
}