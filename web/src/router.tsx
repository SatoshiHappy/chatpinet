import { createBrowserRouter } from 'react-router'
import { AdminField } from './pages/admin/AdminField'
import { AdminModule } from './pages/admin/AdminModule'
import { AdminModules } from './pages/admin/AdminModules'
import { NewField } from './pages/admin/NewField'
import { AllRecords } from './pages/AllRecords'
import { Home } from './pages/Home'
import { ModulePage } from './pages/ModulePage'
import { EditRecord, NewRecord } from './pages/RecordForm'
import { RecordPage } from './pages/RecordPage'
import { SearchPage } from './pages/SearchPage'
import { Settings } from './pages/Settings'
import { ViewPage } from './pages/ViewPage'

export const router = createBrowserRouter([
  { path: '/', element: <Home /> },
  { path: '/m/:moduleId', element: <ModulePage /> },
  // 横断の一覧(ホームの横断のウィジェットの「すべて見る」)
  { path: '/all', element: <AllRecords /> },
  { path: '/m/:moduleId/new', element: <NewRecord /> },
  // 実行時のビュー(基盤 §13・見た目.md の「画面: ビュー」)
  { path: '/m/:moduleId/v/:viewId', element: <ViewPage /> },
  { path: '/r/:recordId', element: <RecordPage /> },
  { path: '/r/:recordId/edit', element: <EditRecord /> },
  { path: '/search', element: <SearchPage /> },
  // 設定(モジュールの表示・非表示 = 要求 R4)
  { path: '/settings', element: <Settings /> },
  // 管理の画面(テーブル DF・VS)
  { path: '/admin', element: <AdminModules /> },
  { path: '/admin/m/:moduleId', element: <AdminModule /> },
  { path: '/admin/m/:moduleId/fields/new', element: <NewField /> },
  { path: '/admin/f/:fieldId', element: <AdminField /> },
])
