/**
 * Purpose: React renderer entry point; mounts the root App component and loads
 * global styles. Connected files: src/App.tsx and src/styles.css; App composes
 * the goal, project, task, planner and calendar feature screens.
 */
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
