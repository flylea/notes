import Icon from "@/renderer/components/ui/Icon";
import { Maximize2, Minus, X } from "lucide-react";

export default function Header() {
  return (
    <header className="flex h-14 border-b px-2 items-center">
      <div className="flex items-center justify-end gap-1 w-full">
        <div className="w-4 h-4 rounded-full flex items-center justify-center bg-green-500 cursor-pointer group">
          <Icon
            icon={Minus}
            className="icon size-3 text-green-700 opacity-0 group-hover:opacity-100 transition-opacity duration-200"
          />
        </div>

        <div className="w-4 h-4 rounded-full flex items-center justify-center bg-yellow-500 cursor-pointer group">
          <Icon
            icon={Maximize2}
            className="icon size-3 text-yellow-700 opacity-0 group-hover:opacity-100 transition-opacity duration-200"
          />
        </div>

        <div className="w-4 h-4 rounded-full flex items-center justify-center bg-red-500 cursor-pointer group">
          <Icon
            icon={X}
            className="icon size-3 text-red-700 opacity-0 group-hover:opacity-100 transition-opacity duration-200"
          />
        </div>
      </div>
    </header>
  );
}
