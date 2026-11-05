const http = require("http");
const target = new URL("/login/index.php", process.env.MOODLE_URL);
const request = http.request(target, {
  method: "GET",
  headers: { Host: process.env.MOODLE_WWWROOT_HOST },
}, (response) => {
  response.resume();
  response.on("end", () => {
    console.log(`MOODLE_CANONICAL_PROBE_STATUS=${response.statusCode}`);
    process.exitCode = response.statusCode === 200 ? 0 : 1;
  });
});
request.setTimeout(2000, () => request.destroy(new Error("timeout")));
request.on("error", (error) => {
  console.log(`MOODLE_CANONICAL_PROBE_ERROR=${error.code ?? error.name}`);
  process.exitCode = 1;
});
request.end();
