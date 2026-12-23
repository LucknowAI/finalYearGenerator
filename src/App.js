import { Routes, Route } from "react-router-dom";
import HomeEnhanced from "./pages/HomeEnhanced";
import ResultPage from "./pages/ResultPage";
import HistoryPage from "./pages/HistoryPage";
import ProjectPage from "./pages/ProjectPage";
import ProjectsPage from "./pages/ProjectsPage";
import VivaPage from "./pages/VivaPage";
import ReportPage from "./pages/ReportPage";
import CareerPage from "./pages/CareerPage";
import SharedReportPage from "./pages/SharedReportPage";
import AppHeader from "./components/layout/AppHeader";
import { ThemeModeProvider } from "./hooks/useTheme";

const App = () => {
	return (
		<ThemeModeProvider>
			<div className="min-h-dvh bg-background text-foreground">
				<a
					href="#main"
					className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
				>
					Skip to main content
				</a>
				<AppHeader />
				<main id="main" tabIndex={-1} className="outline-none">
					<Routes>
						<Route path="/" element={<HomeEnhanced />} />
						<Route path="/result" element={<ResultPage />} />
						<Route path="/history" element={<HistoryPage />} />
						<Route path="/projects" element={<ProjectsPage />} />
						<Route path="/project/:id" element={<ProjectPage />} />
						<Route path="/project/:id/viva" element={<VivaPage />} />
						<Route path="/project/:id/report" element={<ReportPage />} />
						<Route path="/project/:id/career" element={<CareerPage />} />
						<Route path="/report/view" element={<SharedReportPage />} />
					</Routes>
				</main>
			</div>
		</ThemeModeProvider>
	);
};

export default App;
