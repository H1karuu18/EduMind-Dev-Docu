import {
  Activity, BarChart2, Bot, BookOpen, Building2, Calendar, CheckSquare, ClipboardList,
  FileText, FolderOpen, GitBranch, LayoutDashboard, Shield, UserCog, type LucideIcon,
} from 'lucide-react';

export type EnterpriseRole = 'faculty' | 'executive_director' | 'admin';

export interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  /** Other page ids that should highlight this item as the current page. */
  aliases?: string[];
}

export const FACULTY_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'my-syllabi', label: 'My Syllabi', icon: FileText, aliases: ['submit-syllabus'] },
  { id: 'lesson-plans', label: 'Lesson Plans', icon: FileText },
  { id: 'ai-session', label: 'AI Knowledge Sessions', icon: Bot },
  { id: 'activity-bank', label: 'Activity Bank', icon: BookOpen },
  { id: 'ppt-bank', label: 'PPT Bank', icon: FolderOpen },
  { id: 'collaboration', label: 'Collaboration Space', icon: CheckSquare, aliases: ['collaborations'] },
];

export const ED_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'pending-approvals', label: 'Pending Approvals', icon: CheckSquare },
  { id: 'version-history', label: 'Revision Audit Trail', icon: GitBranch },
  { id: 'analytics', label: 'Analytics Dashboard', icon: BarChart2 },
  { id: 'repository', label: 'Repository Overview', icon: FolderOpen },
];

export const ADMIN_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'manage-accounts', label: 'Manage Accounts', icon: UserCog },
  { id: 'rbac', label: 'RBAC & Roles', icon: Shield },
  { id: 'departments', label: 'Departments & Subjects', icon: Building2 },
  { id: 'term-settings', label: 'Term Settings', icon: Calendar },
  { id: 'audit-logs', label: 'Audit Logs', icon: ClipboardList },
  { id: 'system-health', label: 'System Health', icon: Activity },
];

export const ROLE_LABELS: Record<EnterpriseRole, string> = {
  faculty: 'Faculty Member',
  executive_director: 'Reviewer · Executive Director',
  admin: 'System Administrator',
};

export function getNavItems(role: EnterpriseRole): NavItem[] {
  if (role === 'faculty') return FACULTY_NAV;
  if (role === 'executive_director') return ED_NAV;
  return ADMIN_NAV;
}

export interface NotificationItem {
  id: string;
  text: string;
  time: string;
}

export const FACULTY_NOTIFICATIONS: NotificationItem[] = [
  { id: 'n1', text: 'New recommendation added for CS301 — Week 4.', time: '2026-09-20 04:00 PM' },
  { id: 'n2', text: 'CS401 syllabus returned for revision by ED.', time: '2026-09-20 02:45 PM' },
];
