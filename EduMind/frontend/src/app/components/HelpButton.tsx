import { HelpCircle } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';

export default function HelpButton() {
  return (
    <div className="fixed bottom-14 right-4 z-30 sm:right-6">
      <Popover>
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="Help"
                className="inline-flex h-12 w-12 cursor-pointer items-center justify-center rounded-full bg-[#1E3A5F] text-white shadow-lg transition-colors duration-200 hover:bg-[#2B5086] active:bg-[#162d4a] aria-expanded:bg-[#2B5086] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3A5F]"
              >
                <HelpCircle className="h-6 w-6" />
              </button>
            </PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent side="left">Help</TooltipContent>
        </Tooltip>
        <PopoverContent
          align="end"
          side="top"
          sideOffset={8}
          className="w-72 max-w-[calc(100vw-2rem)] rounded-xl border-[#E2E8F0] bg-white p-4 shadow-xl data-[state=open]:duration-200 data-[state=closed]:duration-150"
        >
          <p className="mb-2 text-sm font-semibold text-[#1A202C]">Need help?</p>
          <ul className="list-disc space-y-1 pl-4 text-sm text-[#4A5568]">
            <li>Use the menu icon at the top left to switch pages.</li>
            <li>Notifications and settings are at the top right.</li>
            <li>Open your profile at the top right to log out.</li>
          </ul>
        </PopoverContent>
      </Popover>
    </div>
  );
}
