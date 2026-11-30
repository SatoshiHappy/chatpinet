import { createBrowserRouter } from 'react-router'
import { Home } from './pages/Home'
import { ModulePage } from './pages/ModulePage'
import { EditRecord, NewRecord } from './pages/RecordForm'
import { RecordPage } from './pages/RecordPage'
import { SearchPage } from './pages/SearchPage'

export const router = createBrowserRouter([
  { path: '/', element: <Home /> },
  { path: '/m/:moduleId', element: <ModulePage /> },
  { path: '/m/:moduleId/new', element: <NewRecord /> },
  { path: '/r/:recordId', element: <RecordPage /> },
  { path: '/r/:recordId/edit', element: <EditRecord /> },
  { path: '/search', element: <SearchPage /> },
])
