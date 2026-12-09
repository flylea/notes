import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

// clsx 处理条件类名，twMerge 处理 Tailwind 冲突，后写的类覆盖先写的 详见：https://github.com/lukeed/clsx 、https://github.com/dcastil/tailwind-merge
export const cn = (...inputs: ClassValue[]) => {
  return twMerge(clsx(inputs));
};
