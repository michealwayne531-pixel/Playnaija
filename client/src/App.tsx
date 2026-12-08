import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import TelegramSessionBootstrap from "./components/TelegramSessionBootstrap";
import Admin from "@/pages/Admin";
import Account from "@/pages/Account";
import Home from "./pages/Home";

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/games" component={Home} />
      <Route path="/categories" component={Home} />
      <Route path="/categories/:slug" component={Home} />
      <Route path="/product/:slug" component={Home} />
      <Route path="/cart" component={Home} />
      <Route path="/library" component={Home} />
      <Route path="/profile" component={Home} />
      <Route path="/account" component={Account} />
      <Route path="/admin" component={Admin} />
      <Route path="/404" component={NotFound} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="dark">
        <TooltipProvider>
              <Toaster />
              <TelegramSessionBootstrap />
              <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
