package com.kayani.cardashmedia;

import android.app.*;
import android.content.*;
import android.media.*;
import android.media.session.*;
import android.os.*;
import android.view.KeyEvent;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;

/** Answers on 127.0.0.1:8797 only: current track, phone battery and three media keys. */
public class BridgeService extends Service {
  private ServerSocket server;

  static String key(Context c) {
    SharedPreferences p = c.getSharedPreferences("bridge", MODE_PRIVATE);
    String k = p.getString("key", null);
    if (k == null) {
      byte[] b = new byte[8]; new java.security.SecureRandom().nextBytes(b);
      StringBuilder s = new StringBuilder(); for (byte x : b) s.append(String.format("%02x", x & 255));
      k = s.toString(); p.edit().putString("key", k).apply();
    }
    return k;
  }
  @Override public IBinder onBind(Intent i) { return null; }
  @Override public int onStartCommand(Intent intent, int flags, int id) {
    if (intent != null && "stop".equals(intent.getAction())) { stopSelf(); return START_NOT_STICKY; }
    NotificationManager nm = getSystemService(NotificationManager.class);
    nm.createNotificationChannel(new NotificationChannel("bridge", "Media remote", NotificationManager.IMPORTANCE_LOW));
    PendingIntent stop = PendingIntent.getService(this, 1, new Intent(this, BridgeService.class).setAction("stop"), PendingIntent.FLAG_IMMUTABLE);
    startForeground(1, new Notification.Builder(this, "bridge").setSmallIcon(android.R.drawable.ic_media_play).setContentTitle("Car Dash Media is on")
        .setContentText("Listening on this phone only").addAction(new Notification.Action.Builder(null, "Stop", stop).build()).build());
    if (server == null) listen();
    return START_STICKY;
  }
  @Override public void onDestroy() { try { if (server != null) server.close(); } catch (IOException ignored) {} server = null; super.onDestroy(); }

  private void listen() {
    try { server = new ServerSocket(8797, 8, InetAddress.getByName("127.0.0.1")); }
    catch (IOException e) { stopSelf(); return; }
    final ServerSocket s = server;
    new Thread(() -> {
      while (!s.isClosed()) {
        try (Socket c = s.accept()) { c.setSoTimeout(2000); serve(c); }
        catch (Exception ignored) {}
      }
    }).start();
  }
  private void serve(Socket c) throws IOException {
    Http.Request r = Http.parse(new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.ISO_8859_1)));
    if (r == null) return;
    int status = Http.check(r, key(this));
    String body = "{}";
    if (status == 0) {
      String action = Http.action(r);
      if (action != null) { press(action); status = 200; body = "{\"ok\":true}"; }
      else if (r.method.equals("GET") && r.path.equals("/status")) { status = 200; body = status(); }
      else status = 404;
    }
    c.getOutputStream().write(Http.response(status, body).getBytes(StandardCharsets.UTF_8));
  }
  private void press(String a) {
    int code = a.equals("next") ? KeyEvent.KEYCODE_MEDIA_NEXT : a.equals("previous") ? KeyEvent.KEYCODE_MEDIA_PREVIOUS : KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE;
    AudioManager am = getSystemService(AudioManager.class);
    am.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, code));
    am.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, code));
  }
  private String status() {
    String title = "", artist = ""; boolean playing = false, access = false;
    try {
      java.util.List<MediaController> list = getSystemService(MediaSessionManager.class).getActiveSessions(new ComponentName(this, Listener.class));
      access = true;
      MediaController pick = list.isEmpty() ? null : list.get(0);
      for (MediaController m : list) if (m.getPlaybackState() != null && m.getPlaybackState().getState() == PlaybackState.STATE_PLAYING) { pick = m; break; }
      if (pick != null) {
        MediaMetadata md = pick.getMetadata();
        if (md != null) { title = str(md.getText(MediaMetadata.METADATA_KEY_TITLE)); artist = str(md.getText(MediaMetadata.METADATA_KEY_ARTIST)); }
        playing = pick.getPlaybackState() != null && pick.getPlaybackState().getState() == PlaybackState.STATE_PLAYING;
      }
    } catch (SecurityException e) { access = false; }
    int battery = getSystemService(BatteryManager.class).getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
    return "{\"title\":" + Http.quote(title) + ",\"artist\":" + Http.quote(artist) + ",\"playing\":" + playing + ",\"access\":" + access + ",\"battery\":" + battery + "}";
  }
  private static String str(CharSequence s) { return s == null ? "" : s.toString(); }
}
