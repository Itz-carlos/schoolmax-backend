import 'dotenv/config';
import { createApp } from './app.js';

const PORT = Number(process.env.PORT || 4000);
const { app } = createApp();
app.get("/", (req,res)=> res.send("API id running"));
app.listen(PORT, () => {
  console.log(`SchoolMax API server running at http://localhost:${PORT}`);
});
