import EnterpriseFacultyDashboard from './EnterpriseFacultyDashboard';

interface FacultyDashboardProps {
  userName: string;
  onNavigate: (page: string) => void;
}

export default function FacultyDashboard({ userName, onNavigate }: FacultyDashboardProps) {
  return <EnterpriseFacultyDashboard userName={userName} onNavigate={onNavigate} />;
}
