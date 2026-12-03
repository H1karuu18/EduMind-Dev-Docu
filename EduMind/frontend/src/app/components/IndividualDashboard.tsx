import EnterpriseFacultyDashboard from './EnterpriseFacultyDashboard';

type Plan = 'free' | 'pro' | 'pro_plus';

interface IndividualDashboardProps {
  userName: string;
  plan: Plan;
  onNavigate: (page: string) => void;
}

export default function IndividualDashboard({ userName, onNavigate }: IndividualDashboardProps) {
  return <EnterpriseFacultyDashboard userName={userName} onNavigate={onNavigate} />;
}
