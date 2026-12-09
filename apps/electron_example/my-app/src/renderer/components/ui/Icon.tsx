import type { LucideIcon, LucideProps } from 'lucide-react';
import { cn } from '@/lib/utils';

type IconProps = LucideProps & {
  icon: LucideIcon;
};

// 统一默认尺寸并禁止 flex 压缩，调用处只写差异部分 详见：https://lucide.dev/guide/packages/lucide-react
const Icon = ({ icon: Icon, className, ...props }: IconProps) => (
  <Icon className={cn('size-4 shrink-0', className)} {...props} />
);

export default Icon;
