package studio.relaxgames.verbos;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;
import java.util.Locale;

public class MainActivity extends BridgeActivity {

    // Отступы системных панелей (строка состояния, вырез, панель жестов) для CSS: --safe-area-inset-*.
    // WebView рисуется во весь экран (edge-to-edge), а env(safe-area-inset-*) в Android WebView пока нули,
    // поэтому значения передаются странице сами (css/app.css: var(--safe-area-inset-top, env(...))).
    // SystemBars в capacitor.config.json — insetsHandling: disable, чтобы Capacitor не добавлял свои поля.
    private String insetsJs = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Свой модуль приложения: системные настройки уведомлений (напоминания)
        registerPlugin(NotificationSettingsPlugin.class);
        // Свой модуль приложения: окно оценки Google Play
        registerPlugin(StoreReviewPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        WebView webView = getBridge().getWebView();
        ViewCompat.setOnApplyWindowInsetsListener(webView, (v, insets) -> {
            Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            float d = getResources().getDisplayMetrics().density;
            insetsJs = String.format(
                Locale.US,
                "(function(s){s.setProperty('--safe-area-inset-top','%.1fpx');s.setProperty('--safe-area-inset-right','%.1fpx');" +
                "s.setProperty('--safe-area-inset-bottom','%.1fpx');s.setProperty('--safe-area-inset-left','%.1fpx');})(document.documentElement.style);",
                bars.top / d,
                bars.right / d,
                bars.bottom / d,
                bars.left / d
            );
            applyInsets();
            // Дальше без изменений: клавиатуру WebView учитывает сам
            return insets;
        });
        // После перезагрузки страницы (импорт, восстановление копии) — снова
        getBridge().addWebViewListener(new WebViewListener() {
            @Override
            public void onPageCommitVisible(WebView view, String url) {
                applyInsets();
            }

            @Override
            public void onPageLoaded(WebView view) {
                applyInsets();
            }
        });
    }

    private void applyInsets() {
        WebView webView = getBridge().getWebView();
        if (insetsJs != null && webView != null) {
            String js = insetsJs;
            webView.post(() -> webView.evaluateJavascript(js, null));
        }
    }
}
