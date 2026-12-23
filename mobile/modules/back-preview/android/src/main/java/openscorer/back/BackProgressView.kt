package openscorer.back

import android.content.Context
import android.os.Build
import android.window.BackEvent
import android.window.OnBackAnimationCallback
import android.window.OnBackInvokedDispatcher
import androidx.annotation.RequiresApi
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView

/** In a sheet: says how far a finger has gone back, whether it turned round, and when it means it. */
class BackProgressView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  internal val onBackProgress by EventDispatcher<Map<String, Float>>()
  internal val onBackCancel by EventDispatcher<Unit>()
  internal val onBack by EventDispatcher<Unit>()

  private var stop: (() -> Unit)? = null

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    if (Build.VERSION.SDK_INT >= BackGate.SINCE) stop = listen()
  }

  override fun onDetachedFromWindow() {
    stop?.invoke()
    stop = null
    super.onDetachedFromWindow()
  }

  /** As the last to ask in this window: before React Native's own answer, after a keyboard that opens later. */
  @RequiresApi(Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
  private fun listen(): (() -> Unit)? {
    val window = findOnBackInvokedDispatcher() ?: return null
    val finger = object : OnBackAnimationCallback {
      override fun onBackProgressed(event: BackEvent) = onBackProgress(mapOf("progress" to event.progress))
      override fun onBackCancelled() = onBackCancel(Unit)
      override fun onBackInvoked() = onBack(Unit)
    }
    window.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, finger)
    return { window.unregisterOnBackInvokedCallback(finger) }
  }
}
