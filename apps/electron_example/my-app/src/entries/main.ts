import { app } from 'electron';
import started from 'electron-squirrel-startup';
import { startMainProcess } from '../main/app';

if (started) {
  app.quit();
}

startMainProcess();
