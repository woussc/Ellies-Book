import XCTest

final class FenuBookFileStoreTests: XCTestCase {
    private var directory: URL!
    private var store: FenuBookFileStore!

    override func setUpWithError() throws {
        directory = FileManager.default.temporaryDirectory
            .appendingPathComponent("FenuBookFileStoreTests-\(UUID().uuidString)", isDirectory: true)
        store = FenuBookFileStore(directory: directory)
    }

    override func tearDownWithError() throws {
        try? FileManager.default.removeItem(at: directory)
        store = nil
        directory = nil
    }

    func testRoundTripSaveAndLoad() throws {
        let payload = #"{"schema":"fenu/device-store-v1","keys":{"ellies-book:library:v1.md":"saved"}}"#
        try store.write(payload)
        XCTAssertEqual(try store.read(), payload)
        XCTAssertTrue(FileManager.default.fileExists(atPath: store.fileURL.path))
        XCTAssertTrue(store.fileURL.path.contains("/FenuBookFileStoreTests-") || store.directory.path.contains("FenuBookFileStoreTests-"))
    }

    func testAtomicOverwriteReplacesPreviousPayload() throws {
        try store.write(#"{"schema":"fenu/device-store-v1","keys":{"n":"1"}}"#)
        try store.write(#"{"schema":"fenu/device-store-v1","keys":{"n":"2"}}"#)
        XCTAssertEqual(try store.read(), #"{"schema":"fenu/device-store-v1","keys":{"n":"2"}}"#)
        let leftovers = try FileManager.default.contentsOfDirectory(atPath: directory.path)
        XCTAssertEqual(leftovers, ["book.json"])
    }

    func testMissingFileReturnsNilCleanly() throws {
        XCTAssertNil(try store.read())
    }

    func testEmptyPayloadIsRejectedWithoutCrashing() throws {
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        try Data().write(to: store.fileURL)
        XCTAssertThrowsError(try store.read()) { error in
            XCTAssertEqual(error as? FenuBookFileStoreError, .emptyPayload)
        }
        XCTAssertThrowsError(try store.write("   ")) { error in
            XCTAssertEqual(error as? FenuBookFileStoreError, .emptyPayload)
        }
        XCTAssertThrowsError(try store.write("")) { error in
            XCTAssertEqual(error as? FenuBookFileStoreError, .emptyPayload)
        }
    }

    func testCorruptPayloadIsRejectedWithoutCrashing() throws {
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        try Data([0xFF, 0xFE, 0xFD]).write(to: store.fileURL)
        XCTAssertThrowsError(try store.read()) { error in
            XCTAssertEqual(error as? FenuBookFileStoreError, .corruptPayload)
        }

        try Data("{not-json".utf8).write(to: store.fileURL)
        XCTAssertThrowsError(try store.read()) { error in
            XCTAssertEqual(error as? FenuBookFileStoreError, .invalidJSON)
        }
        XCTAssertThrowsError(try store.write("{not-json")) { error in
            XCTAssertEqual(error as? FenuBookFileStoreError, .invalidJSON)
        }
    }

    func testDefaultStoreWritesInsideApplicationSupportFenu() throws {
        let live = try FenuBookFileStore()
        XCTAssertTrue(live.directory.path.hasSuffix("/Fenu") || live.directory.lastPathComponent == "Fenu")
        XCTAssertTrue(live.directory.path.contains("Application Support") || live.directory.path.contains("Application%20Support"))
        XCTAssertFalse(live.directory.path.contains("WebKit"))
        XCTAssertFalse(live.fileURL.path.contains("localStorage"))
    }
}
