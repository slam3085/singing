// Export shaped Mezenets outlines with native CoreText; no rasterization.
import Foundation
import CoreText
import CoreGraphics

let fontURL = URL(fileURLWithPath: CommandLine.arguments[1])
let provider = CGDataProvider(url: fontURL as CFURL)!
let graphicsFont = CGFont(provider)!
let font = CTFontCreateWithGraphicsFont(graphicsFont, 100, nil, nil)
let data = FileHandle.standardInput.readDataToEndOfFile()
let inputs = try JSONSerialization.jsonObject(with: data) as! [String: String]
var output: [String: Any] = [:]
func number(_ v: CGFloat) -> String {
    String(format: "%.4f", Double(v))
}
for (key, text) in inputs {
    let attributes = [NSAttributedString.Key(kCTFontAttributeName as String): font]
    let line = CTLineCreateWithAttributedString(NSAttributedString(string: text, attributes: attributes))
    let runs = CTLineGetGlyphRuns(line) as! [CTRun]
    let combined = CGMutablePath()
    for run in runs {
        let count = CTRunGetGlyphCount(run)
        var glyphs = [CGGlyph](repeating: 0, count: count)
        var positions = [CGPoint](repeating: .zero, count: count)
        CTRunGetGlyphs(run, CFRange(location: 0, length: 0), &glyphs)
        CTRunGetPositions(run, CFRange(location: 0, length: 0), &positions)
        let runFont = (CTRunGetAttributes(run) as NSDictionary)[kCTFontAttributeName] as! CTFont
        precondition(CTFontCopyPostScriptName(runFont) == CTFontCopyPostScriptName(font), "Unexpected font fallback")
        precondition(!glyphs.contains(0), "Missing glyph")
        for i in 0..<count {
            if let path = CTFontCreatePathForGlyph(runFont, glyphs[i], nil) {
                combined.addPath(path, transform: CGAffineTransform(translationX: positions[i].x, y: positions[i].y))
            }
        }
    }
    let bounds = combined.boundingBoxOfPath
    var commands = ""
    combined.applyWithBlock { pointer in
        let e = pointer.pointee
        func point(_ i: Int) -> String { "\(number(e.points[i].x)) \(number(e.points[i].y))" }
        switch e.type {
        case .moveToPoint: commands += "M\(point(0))"
        case .addLineToPoint: commands += "L\(point(0))"
        case .addQuadCurveToPoint: commands += "Q\(point(0)) \(point(1))"
        case .addCurveToPoint: commands += "C\(point(0)) \(point(1)) \(point(2))"
        case .closeSubpath: commands += "Z"
        @unknown default: fatalError("Unknown path command")
        }
    }
    output[key] = ["d": commands, "bounds": [bounds.minX, bounds.minY, bounds.width, bounds.height]]
}
FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: output, options: [.sortedKeys]))
