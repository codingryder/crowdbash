import { BrowserRouter, Navigate, Routes, Route, useLocation } from 'react-router-dom';
import { TopNav } from './components/layout/TopNav';
import { Footer } from './components/layout/Footer';
import { AuthModal } from './components/auth/AuthModal';
import { TermsAcceptModal } from './components/auth/TermsAcceptModal';
import { HomePage } from './pages/HomePage';
import { LeaguePage } from './pages/LeaguePage';
import { CrowdbashRoomPage } from './pages/CrowdbashRoomPage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { ProfilePage } from './pages/ProfilePage';
import { AdminPage } from './pages/AdminPage';
import { RewardsPage } from './pages/RewardsPage';
import { TermsPage, PrivacyPage } from './pages/LegalPages';
import { FeedbackPage } from './pages/FeedbackPage';
import { WatchHomePage } from './pages/WatchHomePage';
import { WatchRoomPage } from './pages/WatchRoomPage';
import { StartRoomPage } from './pages/StartRoomPage';
import { FANTASY_ENABLED } from './lib/features';

function AppContent() {
  const location = useLocation();
  const isRoomPage = location.pathname.startsWith('/room/');

  return (
    <div className="flex flex-col" style={{ minHeight: '100vh', background: 'var(--bg)' }}>
      <TopNav />
      <AuthModal />
      <TermsAcceptModal />
      <div className="flex-1 flex flex-col overflow-hidden">
        <Routes>
          <Route path="/" element={FANTASY_ENABLED ? <HomePage /> : <WatchHomePage />} />
          <Route path="/start-room" element={FANTASY_ENABLED ? <Navigate to="/" replace /> : <StartRoomPage />} />
          {/* /games existed under fantasy. In the voice-rooms pivot, discovery
              lives on the landing page, so old bookmarks and marketing links
              bounce there instead of 404ing. */}
          <Route path="/games" element={<Navigate to="/" replace />} />
          <Route path="/league/:leagueName" element={<LeaguePage />} />
          <Route path="/room/:roomId" element={FANTASY_ENABLED ? <CrowdbashRoomPage /> : <WatchRoomPage />} />
          <Route path="/leaderboard" element={FANTASY_ENABLED ? <LeaderboardPage /> : <Navigate to="/" replace />} />
          <Route path="/leaderboard/:roomId" element={FANTASY_ENABLED ? <LeaderboardPage /> : <Navigate to="/" replace />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/rewards" element={FANTASY_ENABLED ? <RewardsPage /> : <Navigate to="/" replace />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/feedback" element={<FeedbackPage />} />
          <Route path="/admin" element={<AdminPage />} />
        </Routes>
      </div>
      {!isRoomPage && <Footer />}
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppContent />
    </BrowserRouter>
  );
}
