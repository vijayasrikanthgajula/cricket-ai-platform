const express = require("express");
const cors = require("cors");

const app = express();
const PORT = 5000;
const FASTAPI_URL = "http://127.0.0.1:8000/api/v1";

app.use(cors());
app.use(express.json());

app.get("/", (req, res) => {
  res.json({ status: "online", gateway: "Express.js", backend: FASTAPI_URL });
});

app.get("/api/matches/:matchId/overview", async (req, res) => {
  try {
    const r = await fetch(`${FASTAPI_URL}/matches/${req.params.matchId}/overview`);
    res.status(r.status).json(await r.json());
  } catch (e) {
    res.status(502).json({ error: "FastAPI backend unreachable", details: e.message });
  }
});

app.get("/api/players/:playerId/full-profile", async (req, res) => {
  try {
    const r = await fetch(`${FASTAPI_URL}/players/${req.params.playerId}/full-profile`);
    res.status(r.status).json(await r.json());
  } catch (e) {
    res.status(502).json({ error: "FastAPI backend unreachable", details: e.message });
  }
});

app.listen(PORT, () => console.log(`Express Gateway running at http://127.0.0.1:${PORT}`));
