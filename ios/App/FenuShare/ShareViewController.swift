import SwiftUI
import UIKit
import UniformTypeIdentifiers

final class ShareViewController: UIViewController {
    private struct Source {
        let provider: NSItemProvider
        let type: String
        let draft: FenuIncomingDraft
    }

    private var presented = false
    private var host: UIHostingController<FenuShareSheet>?
    private var name = ""
    private var destination = ""
    private var format = ""

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .clear
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard !presented else { return }
        presented = true
        let providers = (extensionContext?.inputItems as? [NSExtensionItem] ?? []).flatMap { $0.attachments ?? [] }
        let supported: [(String, String)] = [(UTType.pdf.identifier, "pdf"), (UTType.image.identifier, "photo"),
                                             ("com.apple.mail.email", "email"), ("public.email-message", "email"),
                                             (UTType.plainText.identifier, "email")]
        guard let snapshot = FenuWidgetSnapshot.stored() else {
            finish(error: FenuIntakeError.noProject)
            return
        }
        do {
            let sources: [Source] = try providers.compactMap { provider in
                guard let (type, format) = supported.first(where: { provider.hasItemConformingToTypeIdentifier($0.0) })
                else { return nil }
                var draft = try FenuIncomingDraft.destination(kind: "share", snapshot: snapshot)
                draft.format = format
                let defaultName = format == "photo" ? "Shared photo" : format == "pdf" ? "Shared PDF" : "Shared email or text"
                let name = provider.suggestedName?.trimmingCharacters(in: .whitespacesAndNewlines)
                draft.name = name.flatMap { $0.isEmpty ? nil : String($0.prefix(120)) } ?? defaultName
                return Source(provider: provider, type: type, draft: draft)
            }
            guard let first = sources.first else { throw FenuIntakeError.unavailable }
            name = sources.count == 1 ? first.draft.name ?? "" : "\(sources.count) shared sources"
            destination = "\(snapshot.bookName) · \(snapshot.period)"
            let kind = first.draft.format
            format = sources.count > 1 ? "One draft per source" : kind == "pdf" ? "PDF document" : kind == "photo" ? "Photo" : "Email or text"
            render(.ready(sources.count)) { [weak self] in self?.save(sources) }
        } catch {
            finish(error: error)
        }
    }

    private func save(_ sources: [Source]) {
        render(.saving)
        Task {
            var saved = 0
            var firstError: Error?
            for source in sources {
                switch await enqueue(source) {
                case .success: saved += 1
                case .failure(let error): if firstError == nil { firstError = error }
                }
            }
            if saved > 0 {
                render(.saved(saved, failed: sources.count - saved)) { [weak self] in
                    self?.extensionContext?.completeRequest(returningItems: nil)
                }
            } else {
                finish(error: firstError ?? FenuIntakeError.unavailable)
            }
        }
    }

    private func enqueue(_ source: Source) async -> Result<Void, Error> {
        let (provider, type, draft) = (source.provider, source.type, source.draft)
        return await withCheckedContinuation { continuation in
            if type == UTType.plainText.identifier {
                provider.loadItem(forTypeIdentifier: type, options: nil) { item, error in
                    continuation.resume(returning: Result {
                        if let error { throw error }
                        guard let string = (item as? String)?.trimmingCharacters(in: .whitespacesAndNewlines), !string.isEmpty
                        else { throw FenuIntakeError.unavailable }
                        guard string.utf16.count <= 20_000 else { throw FenuIntakeError.tooLarge }
                        var textDraft = draft
                        textDraft.text = string
                        try FenuIntakeStore.enqueue(textDraft)
                    })
                }
            } else {
                provider.loadFileRepresentation(forTypeIdentifier: type) { file, error in
                    continuation.resume(returning: Result {
                        if let error { throw error }
                        guard let file else { throw FenuIntakeError.unavailable }
                        let size = try file.resourceValues(forKeys: [.fileSizeKey]).fileSize
                        guard let size, size > 0, size <= FenuIntakeStore.maximumAttachmentBytes else { throw FenuIntakeError.tooLarge }
                        var attachedDraft = draft
                        attachedDraft.attached = true
                        try FenuIntakeStore.enqueue(attachedDraft, attachment: Data(contentsOf: file, options: .mappedIfSafe))
                    })
                }
            }
        }
    }

    private func finish(error: Error) {
        render(.failed(error is FenuIntakeError ? error.localizedDescription : "Could not read this shared source.")) { [weak self] in self?.cancel() }
    }

    private func render(_ state: FenuShareSheet.State, action: @escaping () -> Void = {}) {
        let sheet = FenuShareSheet(state: state, name: name, destination: destination, format: format,
                                   cancel: { [weak self] in self?.cancel() }, action: action)
        if let host {
            host.rootView = sheet
            return
        }
        let host = UIHostingController(rootView: sheet)
        addChild(host)
        host.view.backgroundColor = .clear
        host.view.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(host.view)
        NSLayoutConstraint.activate([host.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
                                     host.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
                                     host.view.topAnchor.constraint(equalTo: view.topAnchor),
                                     host.view.bottomAnchor.constraint(equalTo: view.bottomAnchor)])
        host.didMove(toParent: self)
        self.host = host
    }

    private func cancel() {
        extensionContext?.cancelRequest(withError: NSError(domain: NSCocoaErrorDomain, code: NSUserCancelledError))
    }
}

private struct FenuShareSheet: View {
    enum State { case ready(Int), saving, saved(Int, failed: Int), failed(String) }

    let state: State
    let name: String
    let destination: String
    let format: String
    let cancel: () -> Void
    let action: () -> Void

    var body: some View {
        VStack {
            Spacer(minLength: 0)
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    switch state {
                    case .ready(let count):
                        ZStack {
                            Text("TabCheck").font(.headline.bold()).accessibilityHidden(true)
                            HStack {
                                Button("Cancel", action: cancel).frame(minHeight: 44)
                                Spacer()
                            }
                        }
                        Text("Add to To check").font(.title.bold()).accessibilityAddTraits(.isHeader)
                        HStack(spacing: 12) {
                            Image(systemName: format == "Photo" ? "photo" : "doc.text").accessibilityHidden(true)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(name).font(.headline)
                                Text(format).font(.subheadline).foregroundStyle(.secondary)
                            }
                        }
                        .padding(12).frame(maxWidth: .infinity, alignment: .leading)
                        .background(Color(red: 0.91, green: 0.93, blue: 0.89), in: RoundedRectangle(cornerRadius: 12))
                        VStack(alignment: .leading, spacing: 4) {
                            Text("Destination").font(.caption).foregroundStyle(.secondary)
                            Text(destination).font(.headline)
                        }
                        Text(count == 1 ? "Saves a draft only. Nothing goes into your ledger."
                                       : "Saves one draft per source. Nothing goes into your ledger.").foregroundStyle(.secondary)
                        primary(count == 1 ? "Save draft" : "Save \(count) drafts")
                    case .saving:
                        ProgressView("Saving draft").frame(maxWidth: .infinity).padding()
                    case .saved(let count, let failed):
                        VStack(spacing: 8) {
                            Image(systemName: "checkmark.circle.fill").font(.largeTitle).foregroundStyle(.green).accessibilityHidden(true)
                            Text(count == 1 && failed == 0 ? "Draft in To check" : "\(count) \(count == 1 ? "draft" : "drafts") in To check")
                                .font(.title.bold()).accessibilityAddTraits(.isHeader)
                            if count == 1 && failed == 0 { Text(name) }
                            Text(destination).foregroundStyle(.secondary)
                            if failed > 0 {
                                Text(failed == 1 ? "1 source couldn't be saved." : "\(failed) sources couldn't be saved.")
                            }
                        }
                        .frame(maxWidth: .infinity)
                        primary("Done")
                    case .failed(let message):
                        Text("Draft not saved").font(.title.bold()).accessibilityAddTraits(.isHeader)
                        Text(message)
                        primary("Done")
                    }
                }
                .padding(20)
                .foregroundStyle(Color(red: 0.16, green: 0.21, blue: 0.18))
            }
            .fixedSize(horizontal: false, vertical: true)
            .background(Color(red: 1, green: 0.996, blue: 0.976), in: RoundedRectangle(cornerRadius: 24))
        }
        .padding(.horizontal, 8)
    }

    private func primary(_ title: String) -> some View {
        Button(action: action) {
            Text(title).font(.headline).frame(maxWidth: .infinity, minHeight: 44)
        }
        .buttonStyle(.plain)
        .foregroundStyle(Color(red: 0.17, green: 0.09, blue: 0.05))
        .background(Color(red: 0.96, green: 0.48, blue: 0.20), in: RoundedRectangle(cornerRadius: 12))
    }
}
