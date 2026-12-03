type DemoRole = "Educator" | "Reviewer" | "Admin" | "System Admin";

export const LOCAL_DEMO_ACCOUNTS: {
  email: string;
  password: string;
  fullName: string;
  role: DemoRole;
}[] = import.meta.env.DEV && import.meta.env.VITE_ENABLE_DEMO_LOGIN === "true"
  ? [
      {
        email: "pro@edumind.com",
        password: "EduMindDemo2026!",
        fullName: "Primary Demo Educator",
        role: "Educator",
      },
      {
        email: "free@edumind.com",
        password: "EduMindDemo2026!",
        fullName: "Invited Co-author Demo Educator",
        role: "Educator",
      },
      {
        email: "faculty@apc.edu.ph",
        password: "EduMindDemo2026!",
        fullName: "Faculty Reviewer",
        role: "Reviewer",
      },
      {
        email: "ed@apc.edu.ph",
        password: "EduMindDemo2026!",
        fullName: "Executive Director Reviewer",
        role: "Reviewer",
      },
      {
        email: "admin@apc.edu.ph",
        password: "EduMindDemo2026!",
        fullName: "Institutional Admin",
        role: "Admin",
      },
      {
        email: "system-admin@edumind.com",
        password: "EduMindDemo2026!",
        fullName: "System Admin",
        role: "System Admin",
      },
    ]
  : [];

export function authenticateLocalDemo(email: string, password: string) {
  return LOCAL_DEMO_ACCOUNTS.find(
    (account) =>
      account.email === email.trim().toLowerCase() &&
      account.password === password,
  ) ?? null;
}
