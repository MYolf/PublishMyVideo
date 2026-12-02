import { ReactNode } from "react"

interface SectionsProps {
    title: string
    description: string
    children: ReactNode
}

export default function Sections({ title, description, children }: SectionsProps) {
    return (
        <div className="flex flex-col items-center justify-center text-center w-full font-serif">
            <div className="flex flex-col gap-4 max-w-300">
                <h1 className="text-bold text-4xl"> {title} </h1>
                <p className="text-lg"> {description} </p>
                {children}
            </div>
        </div>
    )
}