package com.lungpee.duo;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

/**
 * Lungpee Remote — one-tap chooser for Lung Peerapong's HUAWEI MatePad SE 11.
 *
 * OpenCode web UI on both machines is exposed over the tailnet only via
 * a tiny HTTP proxy (LocalAI\oc-proxy\proxy.js, port 3088) bound to each
 * host's Tailscale IP, forwarding to a standalone `opencode serve`
 * (Laptop: 4098, Home: 4096) and injecting the server Basic-auth header
 * upstream so the tablet browser never sees a sign-in prompt. Raw IPs
 * are used because MagicDNS names do not resolve in Chrome on the tablet:
 *   Laptop: http://100.96.219.112:3088/
 *   Home:   http://100.118.18.110:3088/
 * RustDesk and Tailscale buttons just launch those apps (the user picks
 * the saved recent connection inside RustDesk).
 * Every failure is shown as a Toast — never swallowed silently.
 */
public class MainActivity extends Activity {

    private static final String LAPTOP_OC_URL =
            "http://100.96.219.112:3088/";
    private static final String HOME_OC_URL =
            "http://100.118.18.110:3088/";

    private void toast(String msg) {
        Toast.makeText(this, msg, Toast.LENGTH_LONG).show();
    }

    private void openUrl(String url, String label) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            startActivity(i);
        } catch (Exception e) {
            toast("เปิด " + label + " ไม่สำเร็จ: " + e.getMessage());
        }
    }

    private void openApp(String pkg, String label) {
        PackageManager pm = getPackageManager();
        Intent i = pm.getLaunchIntentForPackage(pkg);
        if (i == null) {
            toast("ไม่พบแอป " + label + " ในเครื่องนี้");
            return;
        }
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            startActivity(i);
            if ("RustDesk".equals(label)) {
                toast("RustDesk เปิดแล้ว: แตะรายการ Laptop หรือ Home ในรายการล่าสุด");
            }
        } catch (Exception e) {
            toast("เปิด " + label + " ไม่สำเร็จ: " + e.getMessage());
        }
    }

    private Button bigButton(String text) {
        Button b = new Button(this);
        b.setText(text);
        b.setTextSize(20);
        b.setAllCaps(false);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 220);
        lp.setMargins(0, 0, 0, 36);
        b.setLayoutParams(lp);
        return b;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setPadding(72, 72, 72, 72);
        root.setBackgroundColor(Color.rgb(32, 36, 42));

        TextView title = new TextView(this);
        title.setText("Lungpee Remote");
        title.setTextColor(Color.WHITE);
        title.setTextSize(34);
        title.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams tlp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        tlp.setMargins(0, 0, 0, 64);
        title.setLayoutParams(tlp);
        root.addView(title);

        Button btnLaptop = bigButton("OpenCode - LAPTOP");
        btnLaptop.setOnClickListener(v -> openUrl(LAPTOP_OC_URL, "OpenCode Laptop"));
        root.addView(btnLaptop);

        Button btnHome = bigButton("OpenCode - HOME");
        btnHome.setOnClickListener(v -> openUrl(HOME_OC_URL, "OpenCode Home"));
        root.addView(btnHome);

        Button btnRd = bigButton("RustDesk (Laptop / Home)");
        btnRd.setOnClickListener(v -> {
            openApp("com.carriez.flutter_hbb", "RustDesk");
        });
        root.addView(btnRd);

        Button btnTs = bigButton("Tailscale");
        btnTs.setOnClickListener(v -> openApp("com.tailscale.ipn", "Tailscale"));
        root.addView(btnTs);

        setContentView(root);
    }
}
