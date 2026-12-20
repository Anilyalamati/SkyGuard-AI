import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { MotionConfig } from 'framer-motion'
import { AppLayout } from './layouts/AppLayout'
import { lazy, Suspense } from 'react'
import { NotFoundPage } from './pages/NotFoundPage'
import './pages/weather.css'

const HomePage = lazy(async () => ({
  default: (await import('./pages/HomePage')).HomePage,
}))
const WeatherPage = lazy(() => import('./pages/WeatherPage'))

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <Suspense
          fallback={
            <div className="content" role="status">
              Loading dashboard…
            </div>
          }
        >
          <Routes>
            <Route element={<AppLayout />}>
              <Route index element={<WeatherPage />} />
              <Route path="demo" element={<HomePage />} />
              <Route path="stations" element={<HomePage page="Stations" />} />
              <Route path="anomalies" element={<HomePage page="Anomalies" />} />
              <Route path="telemetry" element={<HomePage page="Telemetry" />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </Suspense>
      </BrowserRouter>
    </MotionConfig>
  )
}
