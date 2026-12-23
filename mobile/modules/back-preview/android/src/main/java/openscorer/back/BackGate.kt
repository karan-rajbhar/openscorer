package openscorer.back

import android.os.Build
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import androidx.annotation.RequiresApi
import java.lang.ref.WeakReference

/**
 * Android shows the home screen behind an app while a finger goes back, but
 * only when nothing in the app waits for "back". React Native always waits,
 * on the first page too. This stands between it and the phone: what waits is
 * passed on while there is a page to go back to, and held here on the first.
 */
@RequiresApi(Build.VERSION_CODES.TIRAMISU)
internal class BackGate(private val phone: OnBackInvokedDispatcher) : OnBackInvokedDispatcher {
  private val waiting = LinkedHashMap<OnBackInvokedCallback, Int>()

  var firstPage = false
    set(value) {
      if (field == value) return
      field = value
      for ((callback, priority) in waiting) {
        if (value) phone.unregisterOnBackInvokedCallback(callback) else phone.registerOnBackInvokedCallback(priority, callback)
      }
    }

  override fun registerOnBackInvokedCallback(priority: Int, callback: OnBackInvokedCallback) {
    waiting[callback] = priority
    if (!firstPage) phone.registerOnBackInvokedCallback(priority, callback)
  }

  override fun unregisterOnBackInvokedCallback(callback: OnBackInvokedCallback) {
    waiting.remove(callback)
    phone.unregisterOnBackInvokedCallback(callback)
  }

  companion object {
    /** From here on: with `values-v36/bools.xml`. */
    const val SINCE = 36

    /** The open activity's. A new one waits for "back" until the app says otherwise. */
    var open = WeakReference<BackGate>(null)
  }
}
