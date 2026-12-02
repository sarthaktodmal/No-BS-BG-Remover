import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom';
import { ImageProvider } from './context/ImageContext';
import { EditorPage } from './pages/EditorPage';
import { LandingPage } from './pages/LandingPage';

const router = createBrowserRouter([
  {
    path: '/',
    element: <LandingPage />,
  },
  {
    path: '/editor',
    element: <EditorPage />,
  },
  {
    path: '*',
    element: <Navigate to="/" replace />,
  },
]);

export function App() {
  return (
    <ImageProvider>
      <RouterProvider router={router} />
    </ImageProvider>
  );
}

export default App;
