package app.umsicht

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

/**
 * Live-Bild einer Webcam direkt in der App ansehen.
 * Läuft in einem eigenen Prozess (":viewer") mit eigener WebView-Datenablage: fremde Seiten sehen weder
 * die Einstellungen der App noch die Verbindung zur App (keine JS-Brücke, kein Dateizugriff).
 */
class ViewerActivity : ComponentActivity() {
    private var web: WebView? = null
    private var fullView: View? = null
    private var fullCallback: WebChromeClient.CustomViewCallback? = null

    companion object {
        const val EXTRA_URL = "url"
        const val EXTRA_TITLE = "title"
        private var suffixSet = false

        fun isAllowed(url: String): Boolean {
            val u = try { Uri.parse(url.trim()) } catch (e: Exception) { Faults.note(e); return false }
            val s = u.scheme?.lowercase()
            return (s == "https" || s == "http") && !u.host.isNullOrBlank() && url.length <= 2000
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        if (!suffixSet) {
            if (android.os.Build.VERSION.SDK_INT >= 28) try { WebView.setDataDirectorySuffix("viewer") } catch (e: Exception) { Faults.note(e); /* schon gesetzt */ }
            suffixSet = true
        }
        super.onCreate(savedInstanceState)
        val url = intent.getStringExtra(EXTRA_URL) ?: ""
        if (!isAllowed(url)) { finish(); return }
        val title = (intent.getStringExtra(EXTRA_TITLE) ?: "Live-Bild").take(80)
        val d = resources.displayMetrics.density
        val dark = Color.parseColor("#0b0f17")

        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(dark) }
        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL
            setPadding((12 * d).toInt(), (6 * d).toInt(), (6 * d).toInt(), (6 * d).toInt())
        }
        val close = Button(this).apply { text = "✕"; textSize = 18f; setTextColor(Color.WHITE); setBackgroundColor(Color.TRANSPARENT)
            contentDescription = "Schließen"; setOnClickListener { finish() } }
        val tv = TextView(this).apply { text = title; textSize = 17f; setTextColor(Color.WHITE); maxLines = 1
            ellipsize = android.text.TextUtils.TruncateAt.END }
        val ext = Button(this).apply { text = "Im Browser"; isAllCaps = false; textSize = 14f; setTextColor(Color.parseColor("#4dabf7"))
            setBackgroundColor(Color.TRANSPARENT)
            setOnClickListener {
                val cur = web?.url ?: url
                if (isAllowed(cur)) try {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(cur)).addCategory(Intent.CATEGORY_BROWSABLE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                } catch (e: ActivityNotFoundException) { Faults.note(e); /* kein Browser */ }
            } }
        bar.addView(close, LinearLayout.LayoutParams((48 * d).toInt(), (48 * d).toInt()))
        bar.addView(tv, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        bar.addView(ext)
        val progress = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply { max = 100 }
        val frame = FrameLayout(this)
        val wv = WebView(this)
        web = wv
        frame.addView(wv, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        root.addView(bar, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        root.addView(progress, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, (3 * d).toInt()))
        root.addView(frame, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        setContentView(root)
        window.statusBarColor = dark
        window.navigationBarColor = dark

        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val b = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            v.setPadding(b.left, b.top, b.right, b.bottom)
            WindowInsetsCompat.CONSUMED
        }

        with(wv.settings) {
            javaScriptEnabled = true          // Webcam-Player brauchen JavaScript
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW
            javaScriptCanOpenWindowsAutomatically = false
            setSupportMultipleWindows(false)
            mediaPlaybackRequiresUserGesture = false  // Live-Stream startet sofort
            safeBrowsingEnabled = true
            setGeolocationEnabled(false)
            loadWithOverviewMode = true
            useWideViewPort = true
            builtInZoomControls = true
            displayZoomControls = false
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(wv, false)
        wv.setBackgroundColor(Color.BLACK)

        wv.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                // Nur http(s) im Betrachter; intent:, market:, file: usw. werden nicht geöffnet
                return !isAllowed(request.url.toString())
            }
            override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean {
                if (detail.didCrash()) Faults.say("Absturz", "Webcam-Ansicht (WebView) abgestürzt")
                finish(); return true
            }
        }
        wv.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView, p: Int) {
                progress.progress = p
                progress.visibility = if (p >= 100) View.INVISIBLE else View.VISIBLE
            }
            // Vollbild für Video-Player
            override fun onShowCustomView(view: View, callback: CustomViewCallback) {
                if (fullView != null) { callback.onCustomViewHidden(); return }
                fullView = view; fullCallback = callback
                frame.addView(view, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
                bar.visibility = View.GONE
            }
            override fun onHideCustomView() {
                fullView?.let { frame.removeView(it) }
                fullView = null
                fullCallback?.onCustomViewHidden(); fullCallback = null
                bar.visibility = View.VISIBLE
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                when {
                    fullView != null -> wv.webChromeClient?.onHideCustomView()
                    wv.canGoBack() -> wv.goBack()
                    else -> finish()
                }
            }
        })

        if (savedInstanceState == null || wv.restoreState(savedInstanceState) == null) wv.loadUrl(url)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web?.saveState(outState)
    }

    override fun onPause() { super.onPause(); web?.onPause() }
    override fun onResume() { super.onResume(); web?.onResume() }

    override fun onDestroy() {
        web?.let { it.stopLoading(); (it.parent as? ViewGroup)?.removeView(it); it.destroy() }
        web = null
        super.onDestroy()
        // eigener Prozess: nach dem Schließen nichts von der fremden Seite im Speicher lassen
        if (isFinishing) android.os.Process.killProcess(android.os.Process.myPid())
    }
}
