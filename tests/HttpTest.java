import com.kayani.cardashmedia.Http;
import java.io.*;

public class HttpTest {
  static int n = 0;
  static void eq(Object a, Object b, String name) { if (a == null ? b != null : !a.equals(b)) throw new AssertionError(name + ": " + a + " != " + b); n++; }
  static Http.Request req(String s) throws IOException { return Http.parse(new BufferedReader(new StringReader(s))); }
  public static void main(String[] x) throws IOException {
    String ok = "Host: 127.0.0.1:8797\r\nx-remote-key: abc\r\n\r\n";
    Http.Request r = req("POST /action?id=next HTTP/1.1\r\n" + ok);
    eq(Http.check(r, "abc"), 0, "good key"); eq(Http.action(r), "next", "action");
    eq(Http.check(r, "abd"), 401, "wrong key");
    eq(Http.check(req("GET /status HTTP/1.1\r\nHost: 127.0.0.1:8797\r\n\r\n"), "abc"), 401, "no key");
    eq(Http.check(req("GET /status HTTP/1.1\r\nHost: evil.example:8797\r\nx-remote-key: abc\r\n\r\n"), "abc"), 403, "rebinding");
    eq(Http.check(req("OPTIONS /status HTTP/1.1\r\nHost: localhost:8797\r\n\r\n"), "abc"), 204, "preflight");
    eq(Http.action(req("GET /action?id=next HTTP/1.1\r\n" + ok)), null, "GET cannot act");
    eq(Http.action(req("POST /action?id=power HTTP/1.1\r\n" + ok)), null, "unknown key code");
    eq(req(""), null, "empty"); eq(req("junk\r\n\r\n"), null, "junk"); eq(req("GET / HTTP/1.1\r\nX: " + "a".repeat(5000)), null, "long header");
    eq(Http.quote("a\"b\\c\nd"), "\"a\\\"b\\\\c d\"", "escaping");
    System.out.println("PASS media app request rules " + n + "/" + n);
  }
}
