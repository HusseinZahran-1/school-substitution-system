export type SmtpSocket = Pick<Socket, "readable" | "writable" | "opened" | "closed" | "close">;

const encoder = new TextEncoder();

export function mailBase64(value: string) {
  return btoa(Array.from(encoder.encode(value), byte => String.fromCharCode(byte)).join(""));
}

export function smtpMailbox(value: string) {
  return /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z0-9-]+$/.test(value)
    && !/[\r\n]/.test(value);
}

export async function submitSmtp(socket: SmtpSocket, sender: string, password: string, recipient: string, mime: string,
  timeoutMs = 15000) {
  void socket.closed.catch(() => {});
  const reader = socket.readable.getReader();
  const writer = socket.writable.getWriter();
  const decoder = new TextDecoder();
  let buffer = "";
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function line() {
    while (!buffer.includes("\r\n")) {
      if (buffer.length > 4096) throw new Error("SMTP response too long");
      const chunk = await reader.read();
      if (chunk.done) throw new Error("SMTP connection closed");
      buffer += decoder.decode(chunk.value, { stream: true });
    }
    const end = buffer.indexOf("\r\n");
    if (end > 4096) throw new Error("SMTP response too long");
    const result = buffer.slice(0, end);
    buffer = buffer.slice(end + 2);
    return result;
  }

  async function expect(stage: string, ...accepted: number[]) {
    for (let i = 0; i < 50; i++) {
      const match = /^([2-5]\d{2})([- ]|$)/.exec(await line());
      if (!match) throw new Error(`Invalid SMTP reply during ${stage}`);
      const code = Number(match[1]);
      if (!accepted.includes(code)) throw new Error(`SMTP ${stage} rejected (${code})`);
      if (match[2] !== "-") return code;
    }
    throw new Error(`Incomplete SMTP reply during ${stage}`);
  }

  async function command(value: string) {
    await writer.write(encoder.encode(value + "\r\n"));
  }

  async function deliver() {
    if (!smtpMailbox(sender) || !smtpMailbox(recipient)) throw new Error("Invalid SMTP address");
    await socket.opened;
    await expect("greeting", 220);
    await command("EHLO localhost");
    await expect("EHLO", 250);
    const authorization = mailBase64(`\0${sender}\0${password}`);
    await command(`AUTH PLAIN ${authorization}`);
    if (await expect("authentication", 235, 334) === 334) {
      await command(authorization);
      await expect("authentication", 235);
    }
    await command(`MAIL FROM:<${sender}>`);
    await expect("sender", 250);
    await command(`RCPT TO:<${recipient}>`);
    await expect("recipient", 250, 251);
    await command("DATA");
    await expect("DATA", 354);
    await command(mime.replace(/^\./gm, "..") + "\r\n.");
    await expect("delivery", 250);
  }

  try {
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("SMTP operation timed out")), timeoutMs);
    });
    await Promise.race([deliver(), deadline]);
  } finally {
    clearTimeout(timer);
    reader.releaseLock();
    writer.releaseLock();
    // Once Gmail accepts DATA, closure errors do not change the delivery result.
    void socket.close().catch(() => {});
  }
}
