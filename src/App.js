import { useLayoutEffect } from "react";
import { Outlet, Routes, Route, useLocation, useNavigationType } from "react-router-dom";
import HomeEnhanced from "./pages/HomeEnhanced";
import ResultPage from "./pages/ResultPage";
import HistoryPage from "./pages/HistoryPage";
import ProjectPage from "./pages/ProjectPage";
import ProjectsPage from "./pages/ProjectsPage";
import VivaPage from "./pages/VivaPage";
import ReportPage from "./pages/ReportPage";
import CareerPage from "./pages/CareerPage";
import PresentationPage from "./pages/PresentationPage";
import SharedReportPage from "./pages/SharedReportPage";
import JoinPage from "./pages/JoinPage";
import LandingPage from "./pages/LandingPage";
import LoginPage from "./pages/LoginPage";
import TeamPage from "./pages/TeamPage";
import BookStage from "./components/book/BookStage";
import AppHeader from "./components/layout/AppHeader";
import { ThemeModeProvider } from "./hooks/useTheme";

/** Every page except the landing, login and form pages is one full-width sheet of the register. */
const Sheet = () => (
	<div className="sheet mx-auto max-w-6xl">
		<Outlet />
	</div>
);

/** A new page starts at its top. Back and forward keep the browser's own position. This runs before a page's own effects, which may scroll to a task. */
const useScrollToTop = () => {
	const { pathname } = useLocation();
	const type = useNavigationType();
	useLayoutEffect(() => {
		if (type === "PUSH") window.scrollTo(0, 0);
	}, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps
};

const App = () => {
	useScrollToTop();
	return (
		<ThemeModeProvider>
			<div className="cloth min-h-dvh text-foreground">
				<a
					href="#main"
					className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-card focus:px-4 focus:py-2 focus:font-semibold focus:text-heading"
				>
					Skip to main content
				</a>
				<AppHeader />
				<main id="main" tabIndex={-1} className="outline-none">
					<Routes>
						<Route element={<BookStage />}>
							<Route path="/" element={<LandingPage />} />
							<Route path="/login" element={<LoginPage />} />
						</Route>
						<Route path="/form" element={<HomeEnhanced />} />
						<Route element={<Sheet />}>
							<Route path="/result" element={<ResultPage />} />
							<Route path="/history" element={<HistoryPage />} />
							<Route path="/projects" element={<ProjectsPage />} />
							<Route path="/project/:id" element={<ProjectPage />} />
							<Route path="/project/:id/viva" element={<VivaPage />} />
							<Route path="/project/:id/report" element={<ReportPage />} />
							<Route path="/project/:id/career" element={<CareerPage />} />
							<Route path="/project/:id/ppt" element={<PresentationPage />} />
							<Route path="/report/view" element={<SharedReportPage />} />
							<Route path="/join" element={<JoinPage />} />
							<Route path="/team/:teamId" element={<TeamPage />} />
						</Route>
					</Routes>
				</main>
			</div>
		</ThemeModeProvider>
	);
};

export default App;
