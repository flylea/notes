import { RouterProvider } from 'react-router-dom';
import { router } from '@/renderer/router';

export default function App() {
  return <RouterProvider router={router} />;
}
