import {
  Activity, Bell, CheckSquare, ClipboardList, FileText, GitBranch,
  LayoutDashboard, Merge, Share2, UserCog, type LucideIcon,
} from 'lucide-react';

export type EnterpriseRole = 'faculty' | 'executive_director' | 'admin' | 'system_admin';

export interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  /** Other page ids that should highlight this item as the current page. */
  aliases?: string[];
}

export const FACULTY_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'my-syllabi', label: 'My Syllabi', icon: FileText, aliases: ['submit-syllabus', 'syllabus-generation', 'lesson-plans', 'activity-bank', 'ai-session', 'collaboration', 'collaborations'] },
  { id: 'shared-with-me', label: 'Shared With Me', icon: Share2 },
];

export const ED_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'review-queue', label: 'Review Queue', icon: CheckSquare },
  { id: 'my-syllabi', label: 'My Syllabi', icon: FileText, aliases: ['submit-syllabus', 'syllabus-generation', 'lesson-plans', 'activity-bank', 'ai-session', 'collaboration', 'collaborations'] },
  { id: 'shared-with-me', label: 'Shared With Me', icon: Share2 },
  { id: 'notifications', label: 'Notifications', icon: Bell },
];

export const ADMIN_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'merges-retractions', label: 'Merges & Retractions', icon: Merge },
  { id: 'manage-accounts', label: 'Manage Accounts & Roles', icon: UserCog },
  { id: 'system-health', label: 'System Health', icon: Activity },
  { id: 'audit-logs', label: 'Audit Logs', icon: ClipboardList },
];

export const SYSTEM_ADMIN_NAV: NavItem[] = [
  { id: 'system-health', label: 'System Health & Audit', icon: Activity },
];

export const ROLE_LABELS: Record<EnterpriseRole, string> = {
  faculty: 'Faculty Member',
  executive_director: 'Reviewer · Executive Director',
  admin: 'System Administrator',
  system_admin: 'System Admin',
};

export function getNavItems(role: EnterpriseRole): NavItem[] {
  if (role === 'faculty') return FACULTY_NAV;
  if (role === 'executive_director') return ED_NAV;
  if (role === 'system_admin') return SYSTEM_ADMIN_NAV;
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
