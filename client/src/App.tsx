import { Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import Home from './pages/Home';
import GamePage from './pages/Game';
import ChallengePage from './pages/Challenge';
import Computer from './pages/Computer';
import Analysis from './pages/Analysis';
import Explorer from './pages/Explorer';
import Puzzles from './pages/Puzzles';
import Learn, { LessonPage } from './pages/Learn';
import Tournaments from './pages/Tournaments';
import TournamentView from './pages/TournamentView';
import Leaderboard from './pages/Leaderboard';
import Profile, { ProfileGames } from './pages/Profile';
import Friends from './pages/Friends';
import Teams, { TeamView } from './pages/Teams';
import Settings from './pages/Settings';
import { Login, Register } from './pages/Auth';
import Mod from './pages/Mod';
import Watch from './pages/Watch';
import About from './pages/About';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Home />} />
        <Route path="/game/:id" element={<GamePage />} />
        <Route path="/challenge/:id" element={<ChallengePage />} />
        <Route path="/computer" element={<Computer />} />
        <Route path="/analysis" element={<Analysis />} />
        <Route path="/analysis/:gameId" element={<Analysis />} />
        <Route path="/explorer" element={<Explorer />} />
        <Route path="/puzzles" element={<Puzzles />} />
        <Route path="/puzzles/daily" element={<Puzzles daily />} />
        <Route path="/puzzles/:id" element={<Puzzles />} />
        <Route path="/learn" element={<Learn />} />
        <Route path="/learn/:lessonId" element={<LessonPage />} />
        <Route path="/tournaments" element={<Tournaments />} />
        <Route path="/tournament/:id" element={<TournamentView />} />
        <Route path="/leaderboard" element={<Leaderboard />} />
        <Route path="/watch" element={<Watch />} />
        <Route path="/@/:username" element={<Profile />} />
        <Route path="/@/:username/games" element={<ProfileGames />} />
        <Route path="/friends" element={<Friends />} />
        <Route path="/teams" element={<Teams />} />
        <Route path="/team/:slug" element={<TeamView />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/mod" element={<Mod />} />
        <Route path="/about" element={<About />} />
        <Route path="*" element={<div className="card center"><h1>Page not found</h1><p className="dim">This square is empty.</p></div>} />
      </Route>
    </Routes>
  );
}
