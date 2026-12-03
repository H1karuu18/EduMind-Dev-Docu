/** Shared look for the icon buttons on the navy bar (hover, active, open and keyboard-focus states). */
export const ICON_BUTTON =
  'inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg text-white/85 ' +
  'transition-colors duration-200 hover:bg-white/15 hover:text-white active:bg-white/25 ' +
  'aria-expanded:bg-white/20 aria-expanded:text-white ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

export const MENU_CONTENT =
  'max-w-[calc(100vw-1rem)] rounded-xl border-[#E2E8F0] bg-white p-2 shadow-xl ' +
  'data-[state=open]:duration-200 data-[state=closed]:duration-150';

export const POPOVER_CONTENT =
  'max-w-[calc(100vw-1rem)] overflow-hidden rounded-xl border-[#E2E8F0] bg-white p-0 shadow-xl ' +
  'data-[state=open]:duration-200 data-[state=closed]:duration-150';

export const MENU_ITEM =
  'cursor-pointer gap-3 rounded-md px-3 py-2.5 text-sm text-[#4A5568] transition-colors duration-200 ' +
  'hover:bg-[#EBF0F8] hover:text-[#1E3A5F] focus:bg-[#EBF0F8] focus:text-[#1E3A5F]';

export const MENU_ITEM_ACTIVE =
  'bg-[#EBF0F8] font-semibold text-[#1E3A5F] shadow-[inset_3px_0_0_#1E3A5F] hover:bg-[#DCE6F5] focus:bg-[#DCE6F5]';

export const ROW_BUTTON =
  'w-full cursor-pointer px-4 py-3 text-left transition-colors duration-200 hover:bg-[#F1F5F9] ' +
  'focus-visible:bg-[#EBF0F8] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#1E3A5F]';
