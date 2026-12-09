import Dispatcher from "./dispatcher/Dispatcher";
import Driver from "./driver/Driver";

export default function App() {
  const match = window.location.pathname.match(/^\/driver\/(\d+)/);
  return match ? <Driver id={Number(match[1])} /> : <Dispatcher />;
}
