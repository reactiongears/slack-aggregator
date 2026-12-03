export function App() {
  const ping = (window as unknown as { api?: { ping: () => string } }).api?.ping?.();
  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        background: "#0f172a",
        color: "#e2e8f0",
        fontFamily: "system-ui, -apple-system, sans-serif",
        gap: "1rem",
      }}
    >
      <h1 style={{ fontSize: "2rem", margin: 0 }}>Slack Aggregator</h1>
      <p style={{ opacity: 0.7, margin: 0 }}>Electron shell ready</p>
      <code
        style={{
          background: "#1e293b",
          padding: "0.5rem 1rem",
          borderRadius: "0.5rem",
          fontSize: "0.875rem",
        }}
      >
        window.api.ping() → {ping ?? "(preload not loaded)"}
      </code>
    </div>
  );
}
