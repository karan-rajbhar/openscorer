package openscorer.line

import android.app.Application
import android.content.Context
import com.facebook.react.modules.network.OkHttpClientProvider
import expo.modules.core.BasePackage
import expo.modules.core.interfaces.ApplicationLifecycleListener
import java.io.File
import java.util.concurrent.TimeUnit
import okhttp3.Cache

class SignOfLifePackage : BasePackage() {
  override fun createApplicationLifecycleListeners(context: Context): List<ApplicationLifecycleListener> = listOf(SignOfLife)
}

/**
 * All that the app sends to one computer goes over one line that stays open.
 * After a dead spot that line can be gone without the phone knowing, and
 * every new request still takes it: a ball is not sent for minutes though
 * there is a signal again. So each open line is asked for a sign of life,
 * and one that gives none is closed. The next request has a new one.
 */
private object SignOfLife : ApplicationLifecycleListener {
  /** A dead line is noticed after one to two times this. Shorter, and a photo sent over a slow line would be taken for a dead one. */
  private const val EVERY_S = 15L

  override fun onCreate(application: Application) {
    // React Native's own, but one for all: two of them in one folder spoil each other.
    val cache = Cache(File(application.cacheDir, "http-cache"), 10L * 1024 * 1024)
    OkHttpClientProvider.setOkHttpClientFactory {
      OkHttpClientProvider.createClientBuilder().cache(cache).pingInterval(EVERY_S, TimeUnit.SECONDS).build()
    }
  }
}
