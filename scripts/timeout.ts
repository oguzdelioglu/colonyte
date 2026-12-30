/** Ends the tool, together with its server and browser, when it hangs. */
export function exitAfter(milliseconds: number) {
  setTimeout(() => {
    console.log('TIMED OUT');
    process.exit(2);
  }, milliseconds).unref();
}
