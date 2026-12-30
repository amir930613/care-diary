import { MotionConfig } from 'motion/react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './index.css';

if (__NATIVE__) {
  document.documentElement.classList.add('native');
  void import('./lib/native').then((m) => m.startNative());
}
const root = document.getElementById('root');
if (root) createRoot(root).render(<StrictMode><MotionConfig reducedMotion="user"><App /></MotionConfig></StrictMode>);
