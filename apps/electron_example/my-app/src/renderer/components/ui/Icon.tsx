import type { LucideIcon, LucideProps } from "lucide-react";
import { cn } from "@/renderer/lib/utils";

type IconProps = LucideProps & {
  icon: LucideIcon;
};

export default function Icon({
  icon: Icon,
  className,
  ...props
}: IconProps) {
  return <Icon className={cn("size-4 shrink-0", className)} {...props} />;
}
