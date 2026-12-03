import { useRef } from "react";
import { BookOpen, Bot, CheckSquare, ClipboardList, FilePlus2 } from "lucide-react";

interface SyllabiTabsProps {
  currentPage: string;
  onNavigate: (page: string) => void;
}

const TABS = [
  { id: "Generate-syllabus", label: "Syllabus Engine", icon: FilePlus2 },
  { id: "lesson-plans", label: "Lesson Plans", icon: ClipboardList },
  { id: "activity-bank", label: "Activity Bank", icon: BookOpen },
  { id: "ai-session", label: "AI Knowledge Sessions", icon: Bot },
  { id: "collaboration", label: "Collaboration Space", icon: CheckSquare },
];

export default function SyllabiTabs({ currentPage, onNavigate }: SyllabiTabsProps) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const direction = event.key === "ArrowRight" ? 1 : -1;
    const nextIndex = (index + direction + TABS.length) % TABS.length;
    tabRefs.current[nextIndex]?.focus();
  };

  return (
    <div className="sticky top-16 z-30 border-b border-[#E2E8F0] bg-white">
      <nav
        aria-label="My Syllabi navigation"
        role="tablist"
        className="flex min-w-max whitespace-nowrap px-4 sm:px-8"
      >
        {TABS.map((tab, index) => {
          const Icon = tab.icon;
          const isActive = currentPage === tab.id;
          return (
            <button
              key={tab.id}
              ref={(element) => {
                tabRefs.current[index] = element;
              }}
              type="button"
              role="tab"
              aria-selected={isActive}
              tabIndex={isActive ? 0 : -1}
              onClick={() => onNavigate(tab.id)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={`-mb-px flex cursor-pointer items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-[#2B6CB0] ${
                isActive
                  ? "border-[#2B6CB0] text-[#2B6CB0]"
                  : "border-transparent text-[#718096] hover:bg-[#F7FAFC] hover:text-[#4A5568]"
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {tab.label}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
