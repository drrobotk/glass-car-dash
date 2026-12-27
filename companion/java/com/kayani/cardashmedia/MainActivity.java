package com.kayani.cardashmedia;

import android.app.Activity;
import android.content.*;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.*;
import android.provider.Settings;
import android.view.Gravity;
import android.widget.*;

public class MainActivity extends Activity {
  @Override public void onCreate(Bundle b) {
    super.onCreate(b);
    LinearLayout root = new LinearLayout(this);
    root.setOrientation(LinearLayout.VERTICAL); root.setPadding(56, 120, 56, 56); root.setBackgroundColor(Color.rgb(9, 12, 16));
    root.addView(text("Car Dash Media", 26, Color.WHITE));
    root.addView(text("Lets the Car Dash glasses app play, pause and skip your music. It listens on this phone only.", 15, Color.rgb(160, 174, 190)));
    TextView key = text(BridgeService.key(this), 28, Color.rgb(79, 240, 138));
    key.setTypeface(Typeface.MONOSPACE); key.setTextIsSelectable(true); key.setGravity(Gravity.CENTER); key.setPadding(0, 48, 0, 48);
    root.addView(key);
    button(root, "1. Copy pairing key", () -> { getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("pairing key", BridgeService.key(this))); toast("Copied. Paste it into Car Dash settings."); });
    button(root, "2. Allow track names (notification access)", () -> startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)));
    button(root, "3. Start", () -> { startForegroundService(new Intent(this, BridgeService.class)); toast("On"); });
    button(root, "Stop", () -> { stopService(new Intent(this, BridgeService.class)); toast("Off"); });
    setContentView(root);
    if (Build.VERSION.SDK_INT >= 33) requestPermissions(new String[] {"android.permission.POST_NOTIFICATIONS"}, 1);
  }
  private TextView text(String s, int sp, int colour) { TextView t = new TextView(this); t.setText(s); t.setTextSize(sp); t.setTextColor(colour); t.setPadding(0, 0, 0, 16); return t; }
  private void button(LinearLayout root, String label, Runnable run) { Button x = new Button(this); x.setText(label); x.setAllCaps(false); x.setOnClickListener(v -> run.run()); root.addView(x); }
  private void toast(String s) { Toast.makeText(this, s, Toast.LENGTH_SHORT).show(); }
}
