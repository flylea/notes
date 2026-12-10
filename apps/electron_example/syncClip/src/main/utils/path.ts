import { app } from 'electron';
import path from 'node:path';

export const resourcePath = (...parts: string[]) =>
  path.join(
    app.isPackaged ? process.resourcesPath : app.getAppPath(),
    ...parts,
  );
