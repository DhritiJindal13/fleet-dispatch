
import { useEffect, useRef, useState } from "react";
import { API, WS_URL } from "../lib/config";

const json = { "content-type": "application/json" };

const bigBtn = {
  padding: "14px 18px",
  fontSize: 17,
  borderRadius: 10,
  border: "none",
  color: "white",
  cursor: "pointer",
  marginRight: 10,
} as const;

export default function Driver({ id }: { id: number }) {
  const [order, setOrder] = useState<any>(null);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now());

  const [transcript, setTranscript] = useState("");
  const [recording, setRecording] = useState(false);
  const [incidentLoading, setIncidentLoading] = useState(false);
  const [incidentMessage, setIncidentMessage] = useState("");
  const recognitionRef = useRef<any>(null);

  async function load() {
    try {
      const all: any[] = await (await fetch(`${API}/orders`)).json();
      setOrder(
        all.find(
          (o) =>
            o.driver_id === id &&
            (o.status === "assigned" || o.status === "picked_up")
        ) ?? null
      );
    } catch {
      return;
    }
  }

  useEffect(() => {
    load();

    const poll = window.setInterval(load, 2000);
    const tick = window.setInterval(() => setNow(Date.now()), 500);
    const ws = new WebSocket(WS_URL);

    ws.onopen = () =>
      ws.send(JSON.stringify({ type: "takeover", driverId: id }));

    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.type === "order_updated" || msg.type === "order_created") load();
    };

    return () => {
      clearInterval(poll);
      clearInterval(tick);
      ws.close();
      recognitionRef.current?.stop();
    };
  }, [id]);

  async function act(action: string) {
    setError("");

    const res = await fetch(`${API}/orders/${order.id}/${action}`, {
      method: "POST",
      headers: json,
      body: JSON.stringify({ driverId: id }),
    });

    if (!res.ok) {
      setError((await res.json().catch(() => ({}))).error ?? "failed");
    }

    load();
  }

  function startRecording() {
    const SpeechRecognition =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setIncidentMessage(
        "Speech recognition is not supported here. Please type your report."
      );
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = "en-IN";
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onresult = (event: any) => {
      let text = "";
      for (let i = 0; i < event.results.length; i++) {
        text += event.results[i][0].transcript + " ";
      }
      setTranscript(text.trim());
    };

    recognition.onerror = () => {
      setIncidentMessage("Voice recognition failed. You can type instead.");
      setRecording(false);
    };

    recognition.onend = () => setRecording(false);

    recognitionRef.current = recognition;
    setIncidentMessage("");
    recognition.start();
    setRecording(true);
  }

  function stopRecording() {
    recognitionRef.current?.stop();
    setRecording(false);
  }

  async function reportIncident() {
    if (!transcript.trim() || incidentLoading) return;

    setIncidentLoading(true);
    setIncidentMessage("");

    try {
      const res = await fetch(`${API}/incidents`, {
        method: "POST",
        headers: json,
        body: JSON.stringify({
          driverId: id,
          transcript: transcript.trim(),
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Incident submission failed");
      }

      setIncidentMessage(
        `Incident saved: ${data.incident.type}\nLocation: ${
          data.incident.location_text || "Not specified"
        }\nExpected delay: ${data.incident.delay_minutes} minutes\n${
          data.message
        }`
      );

      setTranscript("");
      load();
    } catch (err: any) {
      setIncidentMessage(err.message || "Could not submit incident");
    } finally {
      setIncidentLoading(false);
    }
  }

  const waiting =
    order && order.status === "assigned" && !order.accepted_at;

  const secondsLeft = waiting
    ? Math.max(
        0,
        Math.round((Date.parse(order.assigned_at) + 30000 - now) / 1000)
      )
    : 0;

  return (
    <div style={{ maxWidth: 420, margin: "0 auto", padding: 20 }}>
      <h2>Driver {id}</h2>

      {!order && <p>No active order. Waiting for an assignment.</p>}

      {order && (
        <div>
          <p>
            <b>Order #{order.id}</b>
            <br />
            Pickup: {order.pickup_label}
            <br />
            Dropoff: {order.dropoff_label}
            <br />
            Deadline: {new Date(order.deadline).toLocaleTimeString()}
            <br />
            Status: {waiting ? "waiting for your answer" : order.status}
          </p>

          {waiting && (
            <div>
              <p>Respond within {secondsLeft} seconds</p>
              <button
                style={{ ...bigBtn, background: "#16a34a" }}
                onClick={() => act("accept")}
              >
                Accept
              </button>
              <button
                style={{ ...bigBtn, background: "#dc2626" }}
                onClick={() => act("reject")}
              >
                Reject
              </button>
            </div>
          )}

          {order.status === "assigned" && order.accepted_at && (
            <button
              style={{ ...bigBtn, background: "#2563eb" }}
              onClick={() => act("pickup")}
            >
              Mark picked up
            </button>
          )}

          {order.status === "picked_up" && (
            <button
              style={{ ...bigBtn, background: "#7c3aed" }}
              onClick={() => act("deliver")}
            >
              Mark delivered
            </button>
          )}
        </div>
      )}

      <div
        style={{
          marginTop: 24,
          padding: 14,
          border: "1px solid #d1d5db",
          borderRadius: 10,
        }}
      >
        <h3>Report an incident</h3>
        <p style={{ fontSize: 13, color: "#6b7280" }}>
          Record a voice report or type the incident details.
        </p>

        <button
          style={{
            ...bigBtn,
            background: recording ? "#dc2626" : "#2563eb",
          }}
          onClick={recording ? stopRecording : startRecording}
        >
          {recording ? "Stop recording" : "Start voice report"}
        </button>

        <textarea
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          placeholder="Example: Heavy traffic near Sector 17. Expecting a 15 minute delay."
          rows={4}
          maxLength={2000}
          style={{
            width: "100%",
            boxSizing: "border-box",
            marginTop: 12,
            padding: 10,
            borderRadius: 6,
            border: "1px solid #d1d5db",
            font: "inherit",
          }}
        />

        <button
          style={{
            ...bigBtn,
            background: "#16a34a",
            marginTop: 10,
          }}
          disabled={incidentLoading || !transcript.trim()}
          onClick={reportIncident}
        >
          {incidentLoading ? "Processing..." : "Submit incident"}
        </button>

        {incidentMessage && (
          <pre
            style={{
              whiteSpace: "pre-wrap",
              overflowWrap: "anywhere",
              fontSize: 13,
              marginTop: 12,
            }}
          >
            {incidentMessage}
          </pre>
        )}
      </div>

      {error && <p style={{ color: "#b91c1c" }}>{error}</p>}
    </div>
  );
}
