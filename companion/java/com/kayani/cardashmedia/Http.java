package com.kayani.cardashmedia;

/** The request rules, kept free of Android classes so they can be tested on a desktop JVM. */
public final class Http {
  public static final class Request {
    public final String method, path, query, key, host;
    Request(String method, String path, String query, String key, String host) { this.method = method; this.path = path; this.query = query; this.key = key; this.host = host; }
  }
  public static Request parse(java.io.BufferedReader in) throws java.io.IOException {
    String first = line(in);
    if (first == null) return null;
    String[] p = first.split(" ");
    if (p.length < 3) return null;
    String target = p[1], query = "";
    int q = target.indexOf('?');
    if (q >= 0) { query = target.substring(q + 1); target = target.substring(0, q); }
    String key = "", host = "";
    for (int i = 0; i < 64; i++) {
      String h = line(in);
      if (h == null) return null; // cut off or oversized
      if (h.isEmpty()) return new Request(p[0], target, query, key, host);
      int c = h.indexOf(':');
      if (c < 0) continue;
      String name = h.substring(0, c).trim().toLowerCase(java.util.Locale.ROOT), value = h.substring(c + 1).trim();
      if (name.equals("x-remote-key")) key = value;
      if (name.equals("host")) host = value;
    }
    return null;
  }
  private static String line(java.io.BufferedReader in) throws java.io.IOException {
    StringBuilder b = new StringBuilder();
    for (int c = in.read(); c != -1; c = in.read()) {
      if (c == '\n') return b.toString();
      if (c != '\r') b.append((char) c);
      if (b.length() > 2048) return null;
    }
    return null;
  }
  /** 0 when allowed, otherwise the status to answer with. */
  public static int check(Request r, String key) {
    if (!r.host.equals("127.0.0.1:8797") && !r.host.equals("localhost:8797")) return 403; // blocks DNS rebinding
    if (r.method.equals("OPTIONS")) return 204;
    if (!java.security.MessageDigest.isEqual(r.key.getBytes(), key.getBytes())) return 401;
    return 0;
  }
  public static String action(Request r) {
    if (!r.method.equals("POST") || !r.path.equals("/action")) return null;
    String a = r.query.startsWith("id=") ? r.query.substring(3) : "";
    return a.equals("play_pause") || a.equals("next") || a.equals("previous") ? a : null;
  }
  public static String quote(String s) {
    StringBuilder b = new StringBuilder("\"");
    for (int i = 0; i < s.length() && i < 200; i++) {
      char c = s.charAt(i);
      if (c == '"' || c == '\\') b.append('\\').append(c);
      else if (c < 32) b.append(' ');
      else b.append(c);
    }
    return b.append('"').toString();
  }
  public static String response(int status, String body) {
    byte[] bytes = body.getBytes(java.nio.charset.StandardCharsets.UTF_8);
    return "HTTP/1.1 " + status + " OK\r\nContent-Type: application/json; charset=utf-8\r\nAccess-Control-Allow-Origin: *\r\n"
        + "Access-Control-Allow-Headers: x-remote-key\r\nAccess-Control-Allow-Methods: GET, POST\r\nAccess-Control-Allow-Private-Network: true\r\n"
        + "Content-Length: " + bytes.length + "\r\nConnection: close\r\n\r\n" + body;
  }
}
