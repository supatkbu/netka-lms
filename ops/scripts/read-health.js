fetch("http://127.0.0.1:4000/health")
  .then(async (response) => {
    console.log(response.status);
    console.log(await response.text());
  })
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
