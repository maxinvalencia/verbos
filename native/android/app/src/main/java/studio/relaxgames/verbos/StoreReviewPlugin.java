package studio.relaxgames.verbos;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.play.core.review.ReviewManager;
import com.google.android.play.core.review.ReviewManagerFactory;

/**
 * Окно оценки Google Play внутри приложения (In-App Review; js/native/review.js решает, когда просить).
 * Google Play сам решает, показывать ли окно (своя квота), и не сообщает, показано ли оно и что ответили.
 * Работает только в сборке, установленной из Google Play (в том числе из внутреннего тестирования).
 */
@CapacitorPlugin(name = "StoreReview")
public class StoreReviewPlugin extends Plugin {

    /** Ответ: { requested } — просьба передана Google Play. */
    @PluginMethod
    public void request(PluginCall call) {
        ReviewManager manager = ReviewManagerFactory.create(getContext());
        manager.requestReviewFlow().addOnCompleteListener(task -> {
            if (!task.isSuccessful() || getActivity() == null) {
                // Нет Google Play, нет сети или исчерпана квота — молча пропускаем
                call.resolve(new JSObject().put("requested", false));
                return;
            }
            manager.launchReviewFlow(getActivity(), task.getResult())
                .addOnCompleteListener(done -> call.resolve(new JSObject().put("requested", true)));
        });
    }
}
