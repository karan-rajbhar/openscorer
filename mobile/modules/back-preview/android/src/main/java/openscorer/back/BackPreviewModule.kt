package openscorer.back

import android.os.Build
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class BackPreviewModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("BackPreview")

    AsyncFunction("onFirstPage") { yes: Boolean ->
      if (Build.VERSION.SDK_INT >= BackGate.SINCE) BackGate.open.get()?.firstPage = yes
    }.runOnQueue(Queues.MAIN)

    View(BackProgressView::class) {
      Events("onBackProgress", "onBackCancel", "onBack")
    }
  }
}
